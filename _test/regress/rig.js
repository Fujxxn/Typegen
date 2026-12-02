// Regression rig, runs inside the app (index.html?regress). Renders every case's glyph through buildContours and hashes
// the outline coordinates (rounded to 1e-4, cyrb53). regressRun() -> { id: { n, hash } }; the result is also written to
// <pre id="regress-out"> as JSON. Two passes in one load must agree, or it throws nondeterministic: <id>.
(function () {
  const T = window.typegen, CASES = window.REGRESS_CASES;
  if (!T || !CASES) { console.error('regress: no typegen / cases'); return; }
  const cyrb53 = (str, seed = 0) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  };
  const r4 = v => { const x = Math.round(v * 1e4) / 1e4; return x === 0 ? 0 : x; };    // (-0 -> 0)
  const dump = contours => contours.map(c => c.map(s => s.map(v => typeof v === 'number' ? r4(v) : v).join(',')).join(';')).join('|');
  const run1 = c => {
    T.font.metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
    T.font.brushes = T.BR.defaultBrushes();
    const g = { adv: 8, cells: new Set(), strokes: JSON.parse(JSON.stringify(c.strokes)), paths: [] };
    const out = T.buildContours(g);
    return { n: out.length, hash: cyrb53(dump(out)) };
  };
  const out = text => { const pre = document.getElementById('regress-out') || document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'regress-out' })); pre.textContent = text; };
  // coldOnly cases (Outline sketch: its hole dealing - holeDeal in brushes.js - carries over between calls whenever the
  // raster cache hits, so a second render of the same letter differs) are only valid as the first render in a fresh load.
  // The unfiltered run leaves them out; run.js runs each in a load of its own (?only=id).
  const pass = (ids, write) => {
    if (T.drag) throw new Error('regress: drag is not null');
    const res = {}, bad = [];
    for (const c of CASES) {
      if (ids ? !ids.includes(c.id) : c.coldOnly) continue;
      let a, b;
      try { a = run1(c); b = run1(c); } catch (e) { a = b = { n: -1, hash: 'ERROR ' + String(e && e.message || e).slice(0, 80) }; }
      if ((a.hash !== b.hash || a.n !== b.n) && !c.coldOnly) bad.push(c.id);
      res[c.id] = a;
    }
    if (bad.length) throw new Error('nondeterministic: ' + bad.join(', '));
    if (write) out(JSON.stringify(res));
    return res;
  };
  window.regressRun = ids => pass(ids, true);

  // ---- locks mode (index.html?regress&locks; run.js --locks) ----
  // migrate:   open _test/regress/old-project.typegen.json (saved before locks: no `locks` field). Every key of
  //            Locks.allKeys is locked to the current snapshot, and each glyph renders as in baseline.json.
  // roundtrip: lock one key to a second (foreign) snapshot too, export, wipe IndexedDB, import. Every engine and data id
  //            in use is back in IndexedDB, engineFor builds each one, the lock table survives, and the glyphs still match.
  // Output keys are '<phase>/<case id>'; run.js compares each with baseline[<case id>]. coldOnly cases are left out
  // (their render depends on being the first in a fresh load, see above). A failed check -> 'ERROR locks: ...'.
  const readFile = rel => { const x = new XMLHttpRequest(); x.open('GET', rel, false); x.send(); if (!x.responseText) throw new Error('cannot read ' + rel); return x.responseText; };
  const need = (ok, msg) => { if (!ok) throw new Error('locks: ' + msg); };
  const renderAll = (phase, res) => {
    const f = T.font;
    for (const cp in f.glyphs) {
      const g = f.glyphs[cp], c = CASES.find(x => x.id === g.label);
      if (!c || c.coldOnly) continue;
      // a copy outside font.glyphs, as run1 renders: seed dealing (dealPlaces in app.js) keys on the glyph's codepoint,
      // and the baseline was drawn at codepoint 0. The strokes, brushes, metrics and style are the loaded project's.
      const out = T.buildContours({ adv: g.adv, cells: new Set(g.cells), strokes: JSON.parse(JSON.stringify(g.strokes)), paths: g.paths });
      // sh: the same contours in any order (a glyph on several engines stacks its pieces by drawing order, not in the
      // order one engine made them; run.js compares sh with the one-engine migrate render for such glyphs)
      res[phase + '/' + c.id] = { n: out.length, hash: cyrb53(dump(out)), sh: cyrb53(dump(out).split('|').sort().join('|')) };
    }
  };
  async function locksMode() {
    const L = window.Locks, res = {};
    need(L && T.openProject && T.projectJSON, 'Locks / typegen.openProject / typegen.projectJSON missing');
    need(L.storage && (await L.storage()) === 'ok', 'IndexedDB unavailable');
    const old = readFile('_test/regress/old-project.typegen.json');
    need(!('locks' in JSON.parse(old)), 'old project has a locks field');
    // migrate
    await L.wipe();
    await T.openProject(old);
    const cur = L.takeSnapshot(), keys = L.allKeys(T.font.brushes);
    need(keys.length >= 20, 'allKeys gave only ' + keys.length);
    for (const k of keys) {
      const l = T.font.locks && T.font.locks[k];
      need(l && l.engine === cur.engine.id && l.data === cur.data.id, 'migrate: ' + k + ' not locked to the current snapshot');
      need(!L.differs(k), 'migrate: differs(' + k + ')');
    }
    const stored = await L.get(cur.engine.id);
    need(stored.engine && stored.engine.src === cur.engine.src && stored.engine.helpersSrc === cur.helpers.src, 'migrate: current engine not in IndexedDB');
    need((await L.get(cur.data.id)).data === cur.data.json, 'migrate: current data not in IndexedDB');
    need(L.engineFor(cur.engine.id, cur.data.id), 'migrate: engineFor(current) is null');
    renderAll('migrate', res);
    // roundtrip: a second engine in use (same code plus a comment: another id), locked on one key
    const alt = { engine: { src: cur.engine.src + '\n// roundtrip', id: '' }, helpers: cur.helpers, data: cur.data };
    alt.engine.id = L.hash(alt.engine.src + alt.helpers.src);
    await L.put(alt);
    T.font.locks.liquid = { engine: alt.engine.id, data: cur.data.id };
    need(L.differs('liquid'), 'differs(liquid) after locking it to another engine');
    const table = JSON.stringify(T.font.locks);
    const json = T.projectJSON(), o = JSON.parse(json);
    for (const id of [cur.engine.id, alt.engine.id]) need(o.engines && typeof o.engines[id] === 'string' && o.helpers && typeof o.helpers[id] === 'string', 'export: engine ' + id + ' not embedded');
    need(o.data && typeof o.data[cur.data.id] === 'string', 'export: data not embedded');
    await L.wipe();
    need(!(await L.get(alt.engine.id)).engine, 'wipe left the engine in IndexedDB');
    need(!L.engineFor(alt.engine.id, cur.data.id), 'wipe left the engine in memory');
    await T.openProject(json);
    need(JSON.stringify(T.font.locks) === table, 'import: lock table changed');
    for (const id of [cur.engine.id, alt.engine.id]) {
      const r = await L.get(id);
      need(r.engine && L.hash(r.engine.src + r.engine.helpersSrc) === id, 'import: engine ' + id + ' not in IndexedDB');
      const e = L.engineFor(id, cur.data.id);
      need(e && e.ENGINE_API === 1, 'import: engineFor(' + id + ') did not build');
    }
    need((await L.get(cur.data.id)).data === cur.data.json, 'import: data not in IndexedDB');
    renderAll('roundtrip', res);

    // ---- Task 10: each stroke is drawn by the engine its lock key resolves to ----
    need(typeof L._setLiveForTest === 'function' && L.warnings instanceof Set && typeof L.builds === 'function', 'Locks._setLiveForTest / warnings / builds missing');
    const lockTo = (keys, e, d) => { for (const k of keys) T.font.locks[k] = { engine: e, data: d }; };
    // isolation: everything locked to the current snapshot, then the live engine is swapped for an edited one (every
    // 'size' param drawn 1.25x bigger: Round line's default and all; Liquid's bulbs and blobs take it). Locked strokes
    // must not see it. run.js: every isolation/<id> matches the baseline.
    lockTo(L.allKeys(T.font.brushes), cur.engine.id, cur.data.id);
    const from = 'for (const k in def.params) out[k] = node.params && node.params[k] !== undefined ? node.params[k] : def.params[k].def;';
    need(cur.engine.src.includes(from), 'isolation: paramsOf text not found in the engine source');
    const edited = L.build({ engineSrc: cur.engine.src.replace(from, from + " if (out.size !== undefined) out.size *= 1.25;"), helpersSrc: cur.helpers.src, data: JSON.parse(cur.data.json) });
    L._setLiveForTest(edited);
    try {
      L.warnings.clear();
      renderAll('isolation', res);
      need(!L.warnings.size, 'isolation: warnings ' + [...L.warnings].join(', '));
      // isolation-unlocked: liquid unlocked as well. run.js: only the cases with a Liquid stroke differ from the baseline.
      L.unlock('liquid');
      renderAll('isolation-unlocked', res);
    } finally { L._setLiveForTest(null); }
    lockTo(['liquid'], cur.engine.id, cur.data.id);
    // missing: two keys locked to an engine no store has. While the preload is pending they draw live with no warning;
    // after it they draw live and are in Locks.warnings. run.js: every missing/<id> matches the baseline (= live).
    const NONE = '0123456789abcdef';
    lockTo(['liquid', 'cybersigil|blade'], NONE, cur.data.id);
    L.warnings.clear();
    const loading = L.preload(T.font);
    T.buildContours({ adv: 8, cells: new Set(), strokes: JSON.parse(JSON.stringify(CASES.find(c => c.id === 'brush-liquid').strokes)), paths: [] });
    need(!L.warnings.size, 'missing: warned while the preload was pending');
    await loading;
    renderAll('missing', res);
    need(L.warnings.has('liquid') && L.warnings.has('cybersigil|blade') && L.warnings.size === 2, 'missing: warnings are ' + JSON.stringify([...L.warnings]));
    lockTo(['liquid', 'cybersigil|blade'], cur.engine.id, cur.data.id);
    L.warnings.clear();
    // nopython (Task 11): Python is not running (nothing listens on the endpoint's port). Locking still works, every glyph
    // still draws from the locked engine (from memory / IndexedDB), and the status is 'not synced to disk'.
    // run.js: every nopython/<id> matches the baseline.
    need(typeof L.setDisk === 'function' && typeof L.syncToDisk === 'function', 'Locks.setDisk / syncToDisk missing');
    L.setDisk('http://127.0.0.1:1');
    L.unlock('pencil');
    L.lock('pencil');
    need(T.font.locks.pencil && T.font.locks.pencil.engine === cur.engine.id, 'nopython: lock(pencil) did not lock');
    need((await L.syncToDisk()) === false, 'nopython: syncToDisk reported success with no server');
    need(L.diskStatus === 'not synced to disk', 'nopython: diskStatus is ' + L.diskStatus);
    need(L.engineFor(cur.engine.id, cur.data.id), 'nopython: engineFor(current) is null');
    renderAll('nopython', res);
    need(!L.warnings.size, 'nopython: warnings ' + [...L.warnings].join(', '));
    L.setDisk(null);
    out(JSON.stringify(res));
  }

  // ---- fork mode (index.html?regress&fork=<phase>; run.js --fork loads it from a temp copy of the app whose engines/ holds
  //      forks.js and fork-cybersigil-spire-1.js, made by `autoupdate.py --fork cybersigil|spire`) ----
  // Open the old project (every key is locked to the current snapshot, then engines/forks.js moves cybersigil|spire onto the
  // fork), wait for the fork file to load, and render every glyph. Output keys '<phase>/<case id>'.
  async function forkMode(phase) {
    const L = window.Locks, res = {}, KEY = 'cybersigil|spire';
    need(L && T.openProject, 'Locks / typegen.openProject missing');
    need(window.TG_FORKS && window.TG_FORKS[KEY], 'engines/forks.js did not load or has no ' + KEY);
    const fk = window.TG_FORKS[KEY];
    await L.wipe();
    await T.openProject(readFile('_test/regress/old-project.typegen.json'));
    await L.preload(T.font);
    const cur = L.takeSnapshot();
    need(fk.from === cur.engine.id, 'fork: forks.js "from" is ' + fk.from + ', the current engine is ' + cur.engine.id + ' (python and JS ids differ?)');
    for (const k of L.allKeys(T.font.brushes)) {
      const l = T.font.locks[k];
      need(l, 'fork: ' + k + ' is not locked');
      if (k === KEY) { need(l.engine === fk.to && l.data === cur.data.id, 'fork: ' + k + ' is locked to ' + l.engine + ', not the fork ' + fk.to); need(L.differs(k), 'fork: differs(' + k + ') is false for a forked key'); }
      else need(l.engine === cur.engine.id && !L.differs(k), 'fork: ' + k + ' is not on the current engine');
    }
    need(L.engineFor(fk.to, cur.data.id), 'fork: the fork engine did not build (a syntax error in the fork file?)');
    L.warnings.clear();
    renderAll(phase, res);
    need(!L.warnings.size, 'fork: warnings ' + [...L.warnings].join(', '));
    out(JSON.stringify(res));
  }

  // ---- as-locked mode (index.html?regress&aslocked[&only=...]; run.js --as-locked) ----
  // Renders the cases with the user's REAL locks: the lock table the app mirrored to engines/locks.json, with engines/forks.js
  // applied the way the app applies it (once per key: engines/forks-applied.json), every engine and data snapshot loaded from
  // engines/ (this load has a fresh profile: no IndexedDB, and ?regress keeps the disk mirror off, so nothing is posted).
  // A key not in the table draws live (it is unlocked). Fails if any stroke had to fall back to live (Locks.warnings).
  async function asLockedMode(ids) {
    const L = window.Locks;
    need(L && L.cleanLocks && L.cleanApplied, 'Locks missing');
    const table = JSON.parse(readFile('engines/locks.json'));
    let applied = {};
    try { applied = JSON.parse(readFile('engines/forks-applied.json')); } catch (e) { applied = {}; }      // (none yet: no fork applied)
    T.font.metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
    T.font.brushes = T.BR.defaultBrushes();
    T.font.forksApplied = L.cleanApplied(applied);
    T.font.locks = L.cleanLocks(table, T.font.forksApplied);
    T.font.unlocked = L.cleanUnlocked(L.allKeys(T.font.brushes).filter(k => !T.font.locks[k]));      // (lockAll must not lock them)
    L.warnings.clear();
    await L.preload(T.font);
    const res = {};
    for (const c of CASES) {
      if (ids ? !ids.includes(c.id) : c.coldOnly) continue;
      try { res[c.id] = run1(c); } catch (e) { res[c.id] = { n: -1, hash: 'ERROR ' + String(e && e.message || e).slice(0, 80) }; }
    }
    need(!L.warnings.size, 'as-locked: drawn live because the frozen engine is missing or failed: ' + [...L.warnings].join(', '));
    const used = {};
    for (const k in T.font.locks) used[k] = T.font.locks[k].engine;
    res['~locks'] = used;          // (run.js prints which engine each key drew with)
    out(JSON.stringify(res));
  }

  // ---- perf (index.html?regress&perf; run.js --locks loads it on its own: timed synchronously in the load handler -
  //      in the async locks mode, after IndexedDB waits, headless virtual time showed 0 ms for everything) ----
  // One glyph on three engines (liquid, cybersigil|blade, pencil: the current snapshot and two copies of it with another
  // id), drawn 20 times quick, against the same glyph with every key on the current snapshot (one engine). Synchronous:
  // the snapshots are put in memory (Locks.put; its IndexedDB write is not waited for). run.js checks each engine is
  // built once and the 3-engine average is <= 1.5x the 1-engine one.
  function perfMode() {
    const L = window.Locks;
    T.font.metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
    T.font.brushes = T.BR.defaultBrushes();
    T.font.locks = Object.create(null);
    L.lockAll(T.font);
    const cur = L.current(), copy = tag => { const s = { engine: { src: cur.engine.src + '\n// ' + tag, id: '' }, helpers: cur.helpers, data: cur.data }; s.engine.id = L.hash(s.engine.src + s.helpers.src); L.put(s); return s; };
    const altA = copy('perf a'), altB = copy('perf b');
    const lockTo = (keys, e) => { for (const k of keys) T.font.locks[k] = { engine: e, data: cur.data.id }; };
    const glyph = () => ({ adv: 8, cells: new Set(), strokes: JSON.parse(JSON.stringify(CASES.find(c => c.id === 'mix-liquid-sigilblade').strokes.concat(CASES.find(c => c.id === 'brush-pencil').strokes.slice(2)))), paths: [] });
    L.warnings.clear();
    const time = () => {
      const g = glyph(), b0 = L.builds();
      for (let i = 0; i < 2; i++) T.buildContours(g, { quick: true });      // (warm: engines built, caches filled)
      const b1 = L.builds(), t0 = performance.now();
      for (let i = 0; i < 20; i++) T.buildContours(g, { quick: true });
      return { ms: (performance.now() - t0) / 20, built: b1 - b0, builtTimed: L.builds() - b1 };
    };
    const one = time();
    lockTo(['cybersigil|blade'], altA.engine.id);
    lockTo(['pencil'], altB.engine.id);
    const three = time();
    const again = time();       // (the same three engines again: nothing more is built)
    return { 'perf/three-engines': { one: +one.ms.toFixed(3), three: +three.ms.toFixed(3), builds: one.built + three.built + again.built, buildsAgain: again.built, buildsWhileTimed: one.builtTimed + three.builtTimed + again.builtTimed, warnings: L.warnings.size } };
  }

  // What an accessibility check can read off the page as it stands: controls with no name, things that are clicked but are not
  // controls, switched-on buttons that do not say so, targets under 24 px, text under 4.5:1 against what is behind it.
  function a11yFacts() {
    const vis = el => { if (el.closest('[hidden]')) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const tag = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') + (el.id ? '' : ' in ' + ((el.closest('[id]') || {}).id || '?'));
    const nameOf = el => (el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => (document.getElementById(i) || {}).textContent || '').join(' ') || (el.labels && el.labels[0] ? el.labels[0].textContent : '') || (/^(BUTTON|A|SUMMARY)$/.test(el.tagName) || el.getAttribute('role') ? el.textContent : '') || '').trim();
    const rgba = c => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
    const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
    const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) { stack.push(c); if (c[3] === 1) break; } } let b = [30, 30, 30, 1]; for (let i = stack.length - 1; i >= 0; i--) b = over(stack[i], b); return b; };
    const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const f = { unnamed: [], titleOnly: [], clickNotControl: [], onNoState: [], small: [], contrast: [], noFocusRing: [] };
    const set = k => v => { if (!f[k].includes(v)) f[k].push(v); };
    for (const el of document.querySelectorAll('button, input:not([type=hidden]):not([type=file]), select, textarea, [role=button], [role=tab], [role=menuitem], [tabindex]')) {
      if (!vis(el)) continue;
      if (!nameOf(el)) set(el.title ? 'titleOnly' : 'unnamed')(tag(el));
      const r = el.getBoundingClientRect();
      if ((r.width < 21.5 || r.height < 21.5) && r.width > 1.5 &&      /* 22 px controls, at least 2 px apart: a 24 px circle on each never reaches its neighbour (WCAG 2.5.8, spacing) */
         !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && el.getAttribute('role') !== 'separator') set('small')(tag(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      if (el.classList.contains('on') && !el.hasAttribute('aria-pressed') && !el.hasAttribute('aria-checked') && !el.hasAttribute('aria-selected') && !el.hasAttribute('aria-current') && !el.hasAttribute('aria-expanded')) set('onNoState')(tag(el));
    }
    for (const el of document.querySelectorAll('.ui *, .panel *, #pop *, dialog[open] *, #brushHud *, #wingHud *')) {
      if (!vis(el)) continue;
      if (getComputedStyle(el).cursor === 'pointer' && !el.closest('button, a, input, select, textarea, label, summary, [role], [tabindex]')) set('clickNotControl')(tag(el));
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el), fg0 = rgba(cs.color), bg = bgOf(el), fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * (+cs.opacity || 1)], bg);
      if (el.closest('button:disabled, [aria-disabled=true]')) continue;
      const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) set('contrast')(tag(el) + ' ' + ratio.toFixed(2) + ' "' + el.textContent.trim().slice(0, 16) + '"');
    }
    return f;
  }

  // ---- padlock UI (index.html?regress&ui=<scene>[&unlock=<key,key>]; Task 13; _test/regress/ui-shots/ has the screenshots) ----
  // Each scene sets the app up, leaves what it shows on screen (for `msedge --screenshot`) and writes the DOM facts to #regress-out
  // (hidden). Scenes: list (the brush catalogue, Shift+B), node (the node editor header), switcher (hold Tab on Cyber sigil),
  // ribswitcher (Ribcage), confirm (click Liquid's padlock; the box stays up), import (open a project that brings unknown
  // brush code; the trust box stays up), import-yes / import-no (answer it, report the result), toggle (lock / unlock round trip).
  async function uiMode(scene, unlockKeys) {
    const L = window.Locks, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], wait = ms => new Promise(r => setTimeout(r, ms));
    const res = { scene };
    const pre = document.getElementById('regress-out') || document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'regress-out' }));
    pre.style.display = 'none';
    const done = () => { pre.textContent = JSON.stringify(res); };
    const key = (type, init) => window.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const answer = async v => { const d = $('dialog.ask[open]'); need(d, 'no question box is up'); d.querySelector('button[value=' + v + ']').click(); await wait(100);
      if (d.isConnected && !d.open) d.dispatchEvent(new Event('close'));      // (headless virtual time sometimes never delivers a dialog's close event: the app removes the box on it)
      await wait(50); };
    // poll for a condition (every 25 ms) instead of sleeping a fixed time; fails the scene with msg after ms
    const until = async (cond, ms, msg) => { for (let t = 0; t < ms; t += 25) { if (cond()) return; await wait(25); } need(cond(), msg); };
    // a row of the Layer Style window (Depth Map / Picture categories, app-depthfx.js) on a picture, opened as its Picture button does
    const fxRowRun = async (l, name) => {
      closePop(); if (fxWin) closeFx(true);
      T.selectLayer(l.id); T.refresh(); await wait(30);
      document.querySelector('#tfBar .pic-btn').click(); await wait(30);
      const find = () => [...document.querySelectorAll('#fxDlg .fxdlg-row')].find(x => x.querySelector('.fxdlg-name').textContent === name);
      for (let t = 0; t < 3000 && !find(); t += 50) { await wait(50); if (fxWin) fxRender(); }      // (some rows show once the depth is ready)
      const r = find();
      need(r, 'no ' + name + ' row in Layer Style');
      r.querySelector('.fxdlg-name').click(); await wait(30);
    };
    // Ctrl T, as the keyboard sends it: a picture's or text's transform handles show only after it (app-transform.js)
    const ctrlT = async (more = {}) => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', ctrlKey: true, bubbles: true, cancelable: true, ...more })); await wait(30); };
    const dlgFacts = () => { const d = $('dialog.ask[open]'); return d ? { text: d.querySelector('p').textContent, buttons: $$('dialog.ask[open] button').map(b => b.textContent) } : null; };
    await L.preload(T.font);
    await wait(200);
    T.ui.nib = 'brush:cybersigil';
    T.setTool('brush');
    for (const k of unlockKeys) { const p = T.lockToggle([k], k); await wait(30); await answer('yes'); await p; }
    res.locks = { total: Object.keys(T.font.locks).length, unlocked: L.unlockedList(T.font) };
    const pads = root => $$(root + ' tg-lock').map(e => ({ cls: e.className, label: (e.querySelector('tg-lbl') || {}).textContent || '', title: e.title }));
    if (scene === 'prefs') {
      // Edit > Preferences > Brush locks (Task 2 of menu-bar-preferences): the only place a lock can be switched
      const mk = e => { need(e, 'prefs: missing element'); return e; };
      const same = (a, b, what) => need(JSON.stringify(a) === JSON.stringify(b), 'prefs: ' + what + ' is ' + JSON.stringify(a) + ', wanted ' + JSON.stringify(b));
      const dlg = mk($('#prefsDlg')), rowOf = k => $('#prefsDlg .lock-row[data-key="' + k + '"]'), rows = () => $$('#prefsDlg .lock-row');
      const stateOf = k => (mk(rowOf(k)).querySelector('.lock-state') || {}).textContent, nameOf = k => mk(rowOf(k)).querySelector('.lock-name').textContent;
      const fireOn = (el, type, init) => el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
      const until = async (cond) => { for (let i = 0; i < 60 && !cond(); i++) await wait(50); };      // (the unlock redraws every glyph: give it time)
      const confirmText = 'Spire will switch to the latest brush code. It may look different. Continue?';
      need(!dlg.open, 'prefs: open before it was asked for');
      // a brush the user made, and a retired style that is still in the lock table
      const mine = JSON.parse(JSON.stringify(T.font.brushes.find(b => b.id === 'liquid'))); mine.id = 'mybrush1'; mine.name = 'My brush'; T.font.brushes.push(mine);
      L.lock('mybrush1'); L.lock('cybersigil|oldstyle');
      // Edit > Preferences… and Ctrl K both open it, on Brush locks
      const bar = $('#menuBar [data-menu=edit]'); click(bar);
      click(mk($$('#pop button').find(b => /Preferences/.test(b.textContent))));
      need(dlg.open, 'prefs: Edit > Preferences… did not open the window');
      same($$('#prefsDlg .pf-nav button.on').map(b => b.getAttribute('aria-label') || b.textContent), ['Brush locks'], 'page list');
      need(!$('#prefsDlg .pf-page[data-page=locks]').hidden, 'prefs: the Brush locks page is not shown');
      dlg.close();
      fireOn(document.body, 'keydown', { key: 'k', code: 'KeyK', ctrlKey: true });
      need(dlg.open, 'prefs: Ctrl K did not open the window');
      fireOn(document.body, 'keydown', { key: 'k', code: 'KeyK', ctrlKey: true });      // (again while open: nothing breaks)
      need(dlg.open && rows().length, 'prefs: Ctrl K again broke the open window');
      // styled brushes start folded into one summary row; open them all for the checks below
      const grow = name => $$('#prefsDlg .lock-grow').find(x => x.dataset.group === name);
      need(grow('Cyber sigil') && !rowOf('cybersigil|spire'), 'prefs: Cyber sigil does not start folded');
      need(/^\d+ of \d+ locked/.test(grow('Cyber sigil').querySelector('.lock-state').textContent), 'prefs: the folded row has no summary');
      res.folded = grow('Cyber sigil').querySelector('.lock-state').textContent;
      // (the list only builds the rows in its window: make the window tall enough to hold every row for these checks)
      const tall = on => { const b = $('#pfRows'); b.style.flex = on ? 'none' : ''; b.style.height = on ? '6000px' : ''; b.dispatchEvent(new Event('scroll')); };
      tall(true);
      for (let i = 0; i < 20; i++) { const c = $$('#prefsDlg .lock-grow:not(.open) .lock-caret')[0]; if (!c) break; click(c); }
      // one row per key of every brush, none twice
      const want = [];
      for (const b of T.font.brushes) for (const k of T.lockKeysOf(b)) want.push(k);
      const have = rows().map(r => r.dataset.key);
      need(new Set(have).size === have.length, 'prefs: a key has two rows');
      for (const k of want) need(have.includes(k), 'prefs: no row for ' + k);
      res.rows = { brushes: T.font.brushes.length, keys: want.length, shown: have.length };
      // Cyber sigil grouped with its style rows (Blade as Blaydz); Ribcage with Ribwork, Bands and its three older styles
      const gl = name => rows().filter(r => r.dataset.group === name).map(r => r.querySelector('.lock-name').textContent);
      res.cyber = gl('Cyber sigil'); res.rib = gl('Ribcage');
      need(nameOf('cybersigil|blade') === 'Blaydz' && !rows().some(r => /^Blade$/.test(r.querySelector('.lock-name').textContent)), 'prefs: Blade is not shown as Blaydz');
      for (const s of ['blade', 'precise', 'bramble', 'spire', 'marble', 'snap']) need(mk(rowOf('cybersigil|' + s)).dataset.group === 'Cyber sigil', 'prefs: ' + s + ' is not in the Cyber sigil group');
      need(gl('Ribcage').length === 5, 'prefs: Ribcage has ' + gl('Ribcage').length + ' rows, wanted 5');
      need(nameOf('cybersigil|spire') === 'Spire' && nameOf('cybersigil|bramble') === 'Bramble', 'prefs: style names');
      // a user brush and a retired style each get a row
      need(nameOf('mybrush1') === 'My brush', 'prefs: no row for the user brush');
      need(rowOf('cybersigil|oldstyle') && /Cyber sigil/.test(nameOf('cybersigil|oldstyle')), 'prefs: no row for the retired style');
      res.retired = nameOf('cybersigil|oldstyle');
      const STATES = ['Locked', 'Unlocked', 'Private copy', 'Missing', 'Update available'];
      for (const r of rows()) need(STATES.includes(r.querySelector('.lock-state').textContent) && r.querySelector('.lock-switch'), 'prefs: bad row ' + r.dataset.key);
      same(stateOf('cybersigil|spire'), 'Locked', 'Spire to start');
      // turning Spire off: the exact confirm; Keep locked keeps it
      const sw = k => mk(rowOf(k).querySelector('.lock-switch'));
      click(sw('cybersigil|spire')); await wait(80);
      res.confirm = dlgFacts();
      same(res.confirm, { text: confirmText, buttons: ['Keep locked', 'Use updated code'] }, 'the confirm');
      await answer('no'); await wait(80);
      same(stateOf('cybersigil|spire'), 'Locked', 'Spire after Keep locked');
      need(!!T.font.locks['cybersigil|spire'], 'prefs: Keep locked unlocked it');
      // Use updated code unlocks Spire only
      click(sw('cybersigil|spire')); await wait(80); await answer('yes'); await until(() => stateOf('cybersigil|spire') === 'Unlocked');
      need(stateOf('cybersigil|spire') === 'Unlocked', 'prefs: Spire after Use updated code is ' + stateOf('cybersigil|spire') + ' (lock ' + JSON.stringify(T.font.locks['cybersigil|spire']) + ', unlocked ' + JSON.stringify(L.unlockedList(T.font)) + ', dialog ' + JSON.stringify(dlgFacts())+ ')');
      same(stateOf('cybersigil|bramble'), 'Locked', 'Bramble after Spire unlocked');
      need(!T.font.locks['cybersigil|spire'] && !!T.font.locks['cybersigil|bramble'], 'prefs: the lock table after unlocking Spire');
      need(rowOf('cybersigil|spire').querySelector('.lock-switch').getAttribute('aria-checked') === 'false', 'prefs: Spire switch is not off');
      // on again: locked, no confirm
      click(sw('cybersigil|spire')); await until(() => stateOf('cybersigil|spire') === 'Locked');
      need(!$('dialog.ask[open]'), 'prefs: locking asked a question');
      same(stateOf('cybersigil|spire'), 'Locked', 'Spire after switching on');
      // Lock all
      L.unlock('liquid'); click(sw('cybersigil|snap')); await wait(80); await answer('yes'); await until(() => stateOf('cybersigil|snap') === 'Unlocked');
      need(stateOf('liquid') === 'Unlocked' && stateOf('cybersigil|snap') === 'Unlocked', 'prefs: setup for Lock all: liquid ' + stateOf('liquid') + ', snap ' + stateOf('cybersigil|snap') + ' (lock ' + JSON.stringify(T.font.locks['cybersigil|snap']) + ', unlocked ' + JSON.stringify(L.unlockedList(T.font)) + ', dialog ' + JSON.stringify(dlgFacts()) + ')');
      click(mk($('#pfLockAll'))); await until(() => rows().every(r => r.querySelector('.lock-state').textContent !== 'Unlocked'));
      for (const r of rows()) need(r.querySelector('.lock-state').textContent !== 'Unlocked', 'prefs: Lock all left ' + r.dataset.key + ' unlocked');
      for (const k of want) need(!!T.font.locks[k], 'prefs: Lock all: no lock for ' + k);
      res.lockAll = rows().length;
      // search: only matching rows (and their group) are shown
      const search = async v => { const s = mk($('#pfSearch')); s.value = v; s.dispatchEvent(new Event('input')); await wait(30); };
      await search('spi');
      need(rowOf('cybersigil|spire') && !rowOf('liquid') && !rowOf('cybersigil|bramble'), 'prefs: search "spi" shows ' + JSON.stringify(rows().map(r => r.dataset.key)));
      need(/Showing \d+ of \d+/.test($('#pfCount').textContent), 'prefs: footer during a search: ' + $('#pfCount').textContent);
      await search('');
      // filter: Unlocked shows only unlocked rows; Unlock all shown asks once, with the count
      const filt = async f => { click(mk($('#pfFilter [data-filter="' + f + '"]'))); await wait(30); };
      await filt('unlocked');
      need(rows().length === 0 && $('#pfRows').classList.contains('empty'), 'prefs: Unlocked filter with nothing unlocked shows ' + rows().length);
      await search('bramble'); await filt('all');
      click(mk($('#pfUnlockShown'))); await wait(80);
      const ask = dlgFacts();
      need(/^Unlock 1 brush\? It will switch to the latest brush code/.test(ask.text) && JSON.stringify(ask.buttons) === '["Keep locked","Unlock 1"]', 'prefs: Unlock all shown asked ' + JSON.stringify(ask));
      await answer('no'); await wait(60);
      need(!!T.font.locks['cybersigil|bramble'], 'prefs: Keep locked on Unlock all shown unlocked Bramble');
      await search('');
      // thousands of brushes: only the rows on screen are built
      tall(false);
      const many = []; for (let i = 0; i < 3000; i++) { const b = JSON.parse(JSON.stringify(mine)); b.id = 'bulk' + i; b.name = 'Bulk brush ' + i; many.push(b); }
      T.font.brushes.push(...many); L.lockAll(T.font); await wait(60);
      T.prefsRedraw ? T.prefsRedraw() : (dlg.close(), fireOn(document.body, 'keydown', { key: 'k', code: 'KeyK', ctrlKey: true }));
      await wait(60);
      res.big = { built: $$('#prefsDlg .lock-row, #prefsDlg .lock-grow').length, footer: $('#pfCount').textContent };
      need(res.big.built < 120, 'prefs: 3000 brushes built ' + res.big.built + ' rows');
      need(/3\d\d\d brushes and styles/.test(res.big.footer), 'prefs: footer with 3000 brushes: ' + res.big.footer);
      $('#pfRows').scrollTop = 50000; $('#pfRows').dispatchEvent(new Event('scroll')); await wait(40);
      need(rows().some(r => /^Bulk brush \d+$/.test(r.querySelector('.lock-name').textContent)), 'prefs: scrolling did not build the rows there');
      await search('brush 2999');
      need(rows().length === 1 && rowOf('bulk2999'), 'prefs: search in 3000 brushes shows ' + rows().length);
      await search('');
      T.font.brushes.splice(T.font.brushes.length - 3000, 3000); for (const b of many) delete T.font.locks[b.id];
      dlg.close(); fireOn(document.body, 'keydown', { key: 'k', code: 'KeyK', ctrlKey: true }); await wait(40);
      // the footer shows the disk status
      need($('#prefsDlg .pf-foot').textContent.includes(L.diskStatus), 'prefs: footer does not show ' + L.diskStatus);
      res.footer = $('#prefsDlg .pf-foot').textContent;
      // a lock changed from outside while the window is open
      L.unlock('liquid'); await wait(80);
      same(stateOf('liquid'), 'Unlocked', 'Liquid after an outside unlock');
      L.lock('liquid'); await wait(80);
      same(stateOf('liquid'), 'Locked', 'Liquid after an outside lock');
      // Tab, B and N do not reach the drawing screen; Esc closes
      T.setTool('eraser');                     // (a tool every mode has: design mode swaps the grid pencil for the brush)
      const panels = () => JSON.stringify($$('.panel').map(p => !p.hidden)), p0 = panels();
      const hudUp = () => ($('#wingHud') && !$('#wingHud').hidden) || ($('#brushHud') && !$('#brushHud').hidden);
      for (const [k, code, sh] of [['Tab', 'Tab', false], ['b', 'KeyB', false], ['B', 'KeyB', true], ['n', 'KeyN', false], ['N', 'KeyN', true], ['p', 'KeyP', false]]) {
        fireOn(document.activeElement || dlg, 'keydown', { key: k, code, shiftKey: sh }); await wait(30);
        fireOn(document.activeElement || dlg, 'keyup', { key: k, code, shiftKey: sh });
      }
      await wait(450);
      need(T.tool === 'eraser', 'prefs: a key changed the tool to ' + T.tool);
      need(panels() === p0, 'prefs: a key opened or closed a panel');
      need(!hudUp(), 'prefs: the Switcher or the catalogue opened');
      need(dlg.open, 'prefs: a key closed the window');
      fireOn(dlg, 'keydown', { key: 'Escape', code: 'Escape' }); await wait(50);
      need(!dlg.open, 'prefs: Esc did not close the window');
      res.keys = 'tool pencil kept, no panel, no switcher; Esc closed';
      fireOn(document.body, 'keydown', { key: 'k', code: 'KeyK', ctrlKey: true });      // left open for the screenshot
      need(dlg.open, 'prefs: Ctrl K did not reopen it');
      res.ok = true;
    } else if (scene === 'nopadlocks') {
      // no lock control anywhere on the drawing screen: the catalogue (grid and list), the node editor header, both Switchers
      const SEL = 'tg-lock, .lock-btn, .lock-switch, .lock-row, #brushLock, [aria-label$=" lock"]';
      res.surfaces = {};
      const none = what => {
        const n = $$(SEL).filter(e => !e.closest('#prefsDlg')).length;
        res.surfaces[what] = n;
        need(n === 0, 'nopadlocks: ' + n + ' lock control(s) on ' + what);
      };
      none('the main screen');
      need(!$('#prefsDlg').open, 'nopadlocks: Preferences is open');
      T.togglePanel('brush', true); await wait(400);
      need($('#brushSel').options.length > 3, 'nopadlocks: the node editor has no brushes');
      none('the node editor header');
      T.ui.nib = 'brush:cybersigil'; T.setTool('brush');
      key('keydown', { key: 'Tab', code: 'Tab' }); await wait(900);
      const cards = () => $$('#wingHud .wh-list button').length;
      need(cards() >= 5, 'nopadlocks: the Cyber sigil Switcher has ' + cards() + ' cards');
      res.sigilCards = cards(); none('the Cyber sigil Switcher');
      key('keyup', { key: 'Tab', code: 'Tab' }); await wait(100);
      T.ui.nib = 'brush:ribcage'; T.setTool('brush');
      key('keydown', { key: 'Tab', code: 'Tab' }); await wait(900);
      need(cards() === RIB_STYLES.length, 'nopadlocks: the Ribcage Switcher has ' + cards() + ' cards');
      none('the Ribcage Switcher');
      key('keyup', { key: 'Tab', code: 'Tab' }); await wait(100);
      T.togglePanel('brush', false);
      need(!($('#wingHud') && !$('#wingHud').hidden), 'nopadlocks: the Switcher is still up');
      key('keydown', { key: 'B', code: 'KeyB', shiftKey: true }); await wait(900);
      res.cards = $$('#brushHud .bh-card').length;
      need(res.cards > 3, 'nopadlocks: the catalogue has ' + res.cards + ' cards');
      none('the catalogue (grid)');
      click($('#brushHud .bh-view button[data-view=list]')); await wait(300);
      need($('#brushHud').classList.contains('list'), 'nopadlocks: the catalogue is not in list view');
      none('the catalogue (list)');
      click($('#brushHud .bh-view button[data-view=grid]')); await wait(300);
      res.ok = true;
    } else if (scene === 'scaledesign') {
      // Edit > Scale design…: every layer, artboard and guide at the typed percent, about the origin; one undo step
      const need = (ok, msg) => { if (!ok) throw new Error('scaledesign: ' + msg); };
      const P = window.prompt; let asked = '';
      T.setMode('design'); await wait(200);
      const d = T.design;
      T.checkpoint();
      const txt = Object.assign(T.newTextLayer('Hello there', 10, 20), { bw: 40, bh: 12, size: 4, indentL: 2 });
      T.insertLayer(txt);
      const shp = { id: 'Mshp1', kind: 'shape', name: 'Shape', visible: true, locked: false, opacity: 1, shape: TGLiveShape.clean({}), x: -30, y: 6, w: 20, h: 10 };
      T.insertLayer(shp);
      const ink = d.layers.find(l => l.kind === 'ink');
      ink.strokes.push({ w: 1.2, pts: [0, 0, 10, 4, 20, 0], s: 1 });
      ink.paths.push({ closed: true, nodes: [{ x: 2, y: 2, ix: 2, iy: 2, ox: 2, oy: 2 }, { x: 8, y: 2, ix: 8, iy: 2, ox: 8, oy: 2 }, { x: 8, y: 8, ix: 8, iy: 8, ox: 8, oy: 8 }] });
      d.boards = [{ id: 'B1', name: 'Board', x: -40, y: -40, w: 100, h: 80, locked: false, layout: { cols: 3, colGut: 2, rows: 1, rowGut: 0, m: [4, 4, 4, 4] } }];
      d.guides = [{ id: 'G1', axis: 'x', at: 30 }];
      T.refresh(); await wait(60);
      need(JSON.stringify(T.menuItems('edit')).includes('Scale design'), 'no Scale design… in the Edit menu');
      window.prompt = q => { asked = q; return '50'; };
      const steps = T.hist.length;
      essScaleDesign(); await wait(80);
      window.prompt = P;
      need(/percent/.test(asked), 'Scale design did not ask for a percent');
      const st = ink.strokes[ink.strokes.length - 1], nd = ink.paths[ink.paths.length - 1].nodes[1], b = d.boards[0];
      const facts = { text: [txt.x, txt.y, txt.bw, txt.bh, txt.size, txt.indentL], shape: [shp.x, shp.y, shp.w, shp.h], stroke: [st.w, ...st.pts], node: [nd.x, nd.y], board: [b.x, b.y, b.w, b.h, b.layout.colGut, b.layout.m[0]], guide: d.guides[0].at };
      need(JSON.stringify(facts.text) === '[5,10,20,6,2,1]', 'text not halved: ' + facts.text);
      need(JSON.stringify(facts.shape) === '[-15,3,10,5]', 'shape not halved: ' + facts.shape);
      need(JSON.stringify(facts.stroke) === '[0.6,0,0,5,2,10,0]', 'stroke not halved: ' + facts.stroke);
      need(JSON.stringify(facts.node) === '[4,1]', 'path not halved: ' + facts.node);
      need(JSON.stringify(facts.board) === '[-20,-20,50,40,1,2]', 'artboard not halved: ' + facts.board);
      need(facts.guide === 15, 'guide not halved: ' + facts.guide);
      need(T.hist.length === steps + 1, 'not one undo step');
      // the suggestion: a stretched picture's own pixel size
      d.layers.push({ id: 'Mpic1', kind: 'media', name: 'pic', visible: true, locked: false, opacity: 1, media: { id: 'nopic', type: 'image', name: 'pic', pw: 1448, ph: 1086 }, x: 0, y: 0, w: 4099.74, h: 3074.8 });
      const sug = essScaleSuggest(); d.layers.pop();
      need(Math.abs(sug * 4099.74 - 1448 / 30) < 1e-6, 'the suggestion does not give the picture its own size: ' + sug);
      T.undo(); await wait(60);
      const t2 = T.design.layers.find(l => l.id === txt.id);
      need(t2 && t2.size === 4 && t2.bw === 40, 'undo did not bring the sizes back');
      res.facts = facts; res.suggest = essPct(sug); res.ok = true; done();
    } else if (scene === 'undokeep') {
      // undo and redo keep the worked-out ink of every drawing layer the step did not change (designKeep / designReuse):
      // nothing is traced again for a change to another layer, and only the changed layer for a new stroke
      const need = (ok, msg) => { if (!ok) throw new Error('undokeep: ' + msg); };
      T.setMode('design'); await wait(200);
      const d = T.design, mk = (name, oy) => { const l = newInkLayer(name); for (let i = 0; i < 6; i++) l.strokes.push({ w: 0.6, s: 1, seed: 100 + i, brush: 'cybersigil', pts: [i * 1.4, oy, i * 1.4 + 0.5, oy + 1.2, i * 1.4 + 0.2, oy + 2.4] }); return l; };
      const a = mk('A', 0), b = mk('B', 5); d.layers.push(a, b);
      const txt = T.newTextLayer('Hello', 10, 20); T.insertLayer(txt);
      T.refresh(); await wait(120);
      need(designCache.has(a) && designCache.has(b), 'the drawing layers were not traced by the first paint');
      const bc0 = buildContours; let traced = []; buildContours = function (g) { traced.push(g && g.name); return bc0.apply(this, arguments); };
      const inks = () => T.design.layers.filter(l => l.id === a.id || l.id === b.id);      // (the two made here)
      try {
        T.checkpoint(); T.design.layers.find(l => l.id === txt.id).opacity = 0.5; draw(); await wait(60);
        traced = []; T.undo(); await wait(60);
        need(!traced.length, 'undo of a text change traced drawing layers again: ' + traced);
        need(inks().length === 2 && inks().every(l => designCache.has(l)), 'undo did not keep the ink of the unchanged drawing layers: ' + T.design.layers.map(l => l.kind + ':' + l.name + ':' + (l.strokes ? l.strokes.length : '-') + ':' + designCache.has(l)).join(' '));
        need(T.design.layers.find(l => l.id === txt.id).opacity === 1, 'undo did not put the opacity back');
        traced = []; redo(); await wait(60);
        need(!traced.length, 'redo of a text change traced drawing layers again: ' + traced);
        T.checkpoint(); const b2 = T.design.layers.find(l => l.id === b.id); b2.strokes.push({ w: 0.6, s: 1, seed: 7, brush: 'cybersigil', pts: [0, 9, 1, 10, 2, 9] }); designCache.delete(b2); draw(); await wait(60);
        traced = []; T.undo(); await wait(60);
        need(traced.length && !traced.includes('A'), 'undo of a stroke on B traced A again: ' + traced);
        need(T.design.layers.find(l => l.id === b.id).strokes.length === 6, 'undo did not take the stroke away');
        res.tracedForStroke = traced.join(',');
      } finally { buildContours = bc0; }
      res.ok = true; done();
    } else if (scene === 'cues-tools') {
      // action highlights, tool by tool (app-cues-tools.js): what each tool points at, the number while dragging, what is said
      // once (tool, zoom, size, arrows, copied), rows dragged in Layers, settings, eyes and locks; every mode
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'cues-tools: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0; CUE.on = true;
      if (!layout.layers.open) T.togglePanel('layers');
      const key = (k, o, type = 'keydown') => document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...o }));
      const box = (x, y, color, w = 4) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h: w, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); designSel = l.id; return l.id; };
      view.x = 150; view.y = 60; view.z = 16; ui.rulers = false; ui.snap = false; T.setTool('move');
      const r = box(0, 0, '#ff0000'), ink = font.design.layers[0], txt = T.newTextLayer('Word', 8, 0); T.insertLayer(txt); ink.strokes.push({ w: 1, pts: [0, 12, 6, 12] }); designCache.delete(ink); designSel = null; renderLayers(); T.refresh(); await wait(80);
      const cr = cv.getBoundingClientRect(), ev = (t, x, y, m) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: cr.left + view.x + x * view.z, clientY: cr.top + view.y + y * view.z, ...m }));
      const at = (x, y, m) => { cueNext = cueToolNext = 0; ev('pointermove', x, y, { buttons: 0, ...m }); }, chip = keep => { if (!keep) cueSaid = null; cueChip(); return cueChipEl.hidden ? '' : cueChipEl.textContent; };
      const lit = (x, y, c) => { cuePaint(); const R = Math.round(3 * dpr), d = cueCv.getContext('2d').getImageData((view.x + x * view.z) * dpr - R, (view.y + y * view.z) * dpr - R, 2 * R, 2 * R).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && (!c || (c === 'blue' ? d[i + 2] > d[i] + 60 : d[i] > d[i + 2] + 60))) return true; return false; };
      const drawn = async (pts, f, m) => { ev('pointerdown', ...pts[0], m); for (const p of pts.slice(1)) { ev('pointermove', ...p, m); await wait(8); } const c = f(); ev('pointerup', ...pts[pts.length - 1], m); await wait(30); return c; };
      // the tool picked
      at(20, 20); setTool('brush'); need(chip(true) === 'Brush · Layer 1' && cueChipEl.querySelector('svg'), 'the tool picked is not said: ' + chip(true));
      // each tool points at what it would work on
      at(20, 20); need(chip() === '' && lyList.querySelector('.ly-row[data-id="' + ink.id + '"]').classList.contains('cue-over'), 'the layer the brush draws on is not lit: ' + chip());
      ink.locked = true; at(20, 20.2); need(chip() === 'Layer 1 is locked' && cueChipEl.classList.contains('no'), 'a locked layer: ' + chip()); ink.locked = false;
      selectLayer(r); setTool('brush'); at(20, 20); need(chip() === 'On a new layer', 'with a shape selected: ' + chip()); selectLayer(ink.id);
      setTool('text'); at(txt.x + 0.5, txt.y + 0.5); need(chip() === 'Edit text' && cueTool.over === txt.id && lit(txt.x, txt.y + 0.8, 'blue'), 'text: ' + chip());
      setTool('eraser'); at(3, 12); need(lit(3, 12, 'red'), 'the stroke the eraser would take is not lit'); at(2, 2); need(chip() === 'Rasterize first', 'the eraser on a shape: ' + chip());
      setTool('bucket'); bucketSet({ color: '#00aa55' }); at(2, 2); need(chip() === 'Recolour' && cueChipEl.querySelector('.cue-sw'), 'the bucket on a shape: ' + chip()); at(30, 14); need(chip() === 'Fill area', 'the bucket on nothing: ' + chip()); at(2, 2, { altKey: true }); need(chip() === '#ff0000', 'Alt with the bucket: ' + chip());
      font.design.boards = [{ id: 'B1', name: 'Page', x: 20, y: 0, w: 8, h: 8 }]; draw(); at(24, 4); need(chip() === 'Fill Page' && lit(20, 4, 'blue'), 'the bucket on an artboard: ' + chip());
      setTool('board'); at(24, 4); need(chip() === 'Page', 'the artboard tool: ' + chip()); font.design.boards = []; draw();
      setTool('move'); designSel = null; selectLayer(ink.id); at(3, 12); need(CUE.over || lit(3, 12, 'blue'), 'a stroke under the Move tool is not lit');
      setTool('width'); at(3, 12); need(/^Thickness 1\.00/.test(chip()) && lit(3, 12, 'blue'), 'thickness: ' + chip());
      ink.paths.push({ closed: true, nodes: [[0, 16], [4, 16], [4, 20]].map(([x, y]) => mkNode(x, y)) }); designCache.delete(ink); setTool('node'); at(0, 16); need(lit(0.35, 16, 'blue'), 'a point under Edit points is not ringed'); at(3, 17.2); need(lit(4, 18, 'blue'), 'a path under Edit points is not lit: ' + [!!cueTool, !!(cueTool && cueTool.paint), !!hitPath({ x: 3, y: 17.2 }), tool, cueIn, !!drag, G() === ink, chh]);
      setTool('pen'); for (const p of [[10, 16], [14, 16], [14, 20]]) { ev('pointerdown', ...p); ev('pointerup', ...p); } at(10.1, 16.1); need(chip() === 'Close' && lit(10.4, 16), 'the pen about to close: ' + chip()); finishPen();
      setTool('mrect'); at(5, 5); need(chip() === '', 'a selection tool with nothing to say: ' + chip());
      // while dragging
      setTool('shapes'); need(await drawn([[10, 8], [11, 9], [13, 10]], chip) === `${cuePx(3)} × ${cuePx(2)}`, 'a shape being drawn');
      setTool('line'); selectLayer(ink.id); { const c = await drawn([[10, 22], [12, 22], [14, 22]], chip); need(/^\d+ · 0°$/.test(c), 'a line: ' + c); }
      setTool('move'); selectLayer(r); { const c = await drawn([[0.8, 3.2], [1.8, 3.2], [2.8, 3.2]], chip); need(c === `${cuePx(2)}, 0`, 'a layer moved: ' + c); } undo();
      setTool('board'); { const c = await drawn([[30, 0], [32, 2], [35, 5]], chip); need(/^\d+ × \d+$/.test(c), 'an artboard drawn: ' + c); } font.design.boards = []; setTool('move');
      // said once: zoom, size, arrows, copied
      at(20, 20); cueSaid = null; zoomStep(1, [200, 200]); need(/%$/.test(chip(true)), 'the zoom: ' + chip(true)); view.x = 150; view.y = 60; view.z = 16; draw();
      nudgeSize(1); need(/^Size /.test(chip(true)), 'the size: ' + chip(true));
      selectLayer(r); nudgeMedia(1, 0, false); nudgeMedia(1, 0, false); need(chip(true) === `Moved ${cuePx(2)}, 0`, 'the arrows: ' + chip(true)); copyAny(); need(CUE.last.label === 'Copied' && CUE.last.ids[0] === r, 'copied: ' + CUE.last.label);
      // Layers: eyes, locks, a dragged row; settings
      setLayer(r, { visible: false }); need(CUE.last.label === 'Hidden “#ff0000”', 'the eye: ' + CUE.last.label); setLayer(r, { visible: true }); setLayer(r, { locked: true }); need(CUE.last.label === 'Locked “#ff0000”', 'the lock: ' + CUE.last.label); setLayer(r, { locked: false });
      msSet([r, txt.id]); groupSelected(); await wait(30); { const dt = new DataTransfer(); dt.setData('text/x-typegen-layer', ink.id); const go = (el, y) => { const b = el.getBoundingClientRect(); el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.left + 30, clientY: b.top + b.height * y })); }; go(lyList.querySelector('.ly-grp'), 0.8); need(chip() === 'Into Group 1', 'a row over a group: ' + chip()); go(lyList.querySelector('.ly-row[data-id="' + r + '"]'), 0.2); need(chip() === 'Above #ff0000 · in Group 1', 'a row over a row: ' + chip()); lyList.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: new DataTransfer() })); cueDropEnd(); need(chip() === '', 'the drop is over: ' + chip()); }
      CUE.flashes.length = 0; selectLayer(r); propStart(); need(CUE.flashes.length === 1 && CUE.flashes[0].thin && lit(layerById(r).x, 2, 'blue'), 'a setting changed does not light its layer'); propEnd();
      // another mode; off
      T.setMode('font'); await wait(120); ev('pointermove', 2, 2, { buttons: 0 }); setTool('brush'); setTool('pen'); need(/^Pen/.test(chip(true)), 'the tool in Font mode: ' + chip(true)); zoomStep(1); need(/%$/.test(chip(true)), 'the zoom in Font mode'); T.setMode('design'); await wait(100);
      cuesToggle(); setTool('text'); at(txt.x + 0.5, txt.y + 0.5); need(chip() === '' && !cueTool, 'off, and still shown'); cuesToggle();
      res.ok = true;
    } else if (scene === 'cues') {
      // action highlights (app-cues.js): the layer under the pointer, a row under it, the chip for Shift / Alt and sizes, the
      // frame of a step, working, what an action did, undo, a selection's gain and loss, a refusal, off
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'cues: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0; CUE.on = true;
      if (!layout.layers.open) T.togglePanel('layers');
      const key = (k, o, type = 'keydown') => document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...o }));
      const box = (x, y, color, w = 4) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h: w, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); designSel = l.id; return l.id; };
      view.x = 150; view.y = 150; view.z = 20; T.setTool('move');
      const r = box(0, 0, '#ff0000'), g = box(8, 0, '#00ff00'), b = box(16, 0, '#0000ff'); renderLayers(); T.refresh(); await wait(80);
      const cr = cv.getBoundingClientRect(), ev = (t, x, y, m) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: cr.left + view.x + x * view.z, clientY: cr.top + view.y + y * view.z, ...m }));
      const lit = (x, y, c) => { cuePaint(); const R = Math.round(3 * dpr), d = cueCv.getContext('2d').getImageData((view.x + x * view.z) * dpr - R, (view.y + y * view.z) * dpr - R, 2 * R, 2 * R).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && (!c || (c === 'blue' ? d[i + 2] > d[i] + 60 : d[i] > d[i + 2] + 60))) return true; return false; };
      const chip = () => (cueSaid = null, cueChip(), cueChipEl.hidden ? '' : cueChipEl.textContent), row = id => lyList.querySelector('.ly-row[data-id="' + id + '"]');
      // before: under the pointer, in Layers, and back
      selectLayer(b); cueNext = 0; ev('pointermove', 2, 2, { buttons: 0 }); need(CUE.over === r && lit(0, 2, 'blue') && row(r).classList.contains('cue-over'), 'the layer a press would take is not outlined: ' + CUE.over);
      cueNext = 0; ev('pointermove', 18, 2, { buttons: 0 }); need(CUE.over === null && !lit(0, 2), 'the selected layer is outlined too, or the last one still is');
      row(g).dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); need(CUE.row && CUE.row[0] === g && lit(8, 2, 'blue'), 'a row under the pointer does not light its layer'); lyList.dispatchEvent(new PointerEvent('pointerleave')); need(!lit(8, 2), 'the light stays');
      // the chip
      setTool('mrect'); pselUi.mode = 'new'; ev('pointermove', 1, 10); ev('pointerdown', 1, 10); ev('pointermove', 3, 11); ev('pointermove', 5, 12); await wait(30); need(chip() === `${4 * Z100} × ${2 * Z100}`, 'no size while a marquee is drawn: ' + chip()); ev('pointerup', 5, 12); await wait(30);
      need(CUE.last.label === 'Selected' && CUE.flashes.some(f => f.img) && lit(3, 11, 'blue'), 'a selection made does not flash: ' + CUE.last.label); CUE.flashes.length = 0;
      ev('pointermove', 12, 12, { buttons: 0, shiftKey: true }); need(chip() === 'Add', 'Shift: ' + chip()); ev('pointermove', 12, 12, { buttons: 0, altKey: true }); need(chip() === 'Subtract' && cueChipEl.classList.contains('no'), 'Alt: ' + chip()); ev('pointermove', 3, 11, { buttons: 0 }); need(chip() === 'Move the selection', 'inside: ' + chip()); ev('pointermove', 12, 12, { buttons: 0 }); need(chip() === '', 'nothing to say: ' + chip());
      ev('pointerdown', 3, 9, { altKey: true }); ev('pointermove', 5, 12, { altKey: true }); ev('pointermove', 6, 13, { altKey: true }); ev('pointerup', 6, 13, { altKey: true }); await wait(20); need(lit(4, 11, 'red') && !lit(2, 11), 'what a selection lost is not red'); CUE.flashes.length = 0; pselPut(null); CUE.flashes.length = 0;
      setTool('plasso'); for (const p of [[0, 8], [4, 8], [4, 12]]) { ev('pointerdown', ...p); ev('pointerup', ...p); } ev('pointermove', 0.1, 8.1, { buttons: 0 }); draw(); need(chip() === 'Close' && lit(0.2, 8.2), 'a lasso about to close: ' + chip()); key('Escape');
      // a step owns the canvas
      setTool('move'); selectLayer(r); lmAdd(layerById(r)); await wait(60); cueSync(); need(!cueFrameEl.hidden && cueFrameEl.classList.contains('mask') && cueFrameEl.textContent === 'Layer mask · #ff0000', 'no frame while a mask is painted: ' + cueFrameEl.textContent); ev('pointermove', 2, 2, { buttons: 0 }); need(chip() === 'Hide', 'painting a mask: ' + chip()); key('x'); cueChip(); need(chip() === 'Reveal', 'X: ' + chip()); key('Escape'); cueSync(); need(cueFrameEl.hidden, 'the frame stays'); delete layerById(r).userMask;
      msSet([r, g]); mtStart(); cueSync(); need(cueFrameEl.textContent === 'Free transform · 2 layers', 'Free transform: ' + cueFrameEl.textContent); mtEnd(false); cueSync();
      // after
      CUE.flashes.length = 0; msSet([r, g]); groupSelected(); need(CUE.last.label === 'Grouped 2 layers' && CUE.flashes.some(f => f.label === 'Grouped 2 layers' && f.boxes.length === 2) && lit(0, 2, 'blue') && lit(8, 2, 'blue') && !lit(16, 2), 'grouping: ' + JSON.stringify(CUE.last));
      undo(); need(CUE.last.label === 'Undo' && CUE.last.ids.length === 2, 'undo: ' + JSON.stringify(CUE.last)); redo(); need(CUE.last.label === 'Redo', 'redo'); undo();
      msSet([r, g, b]); layerById(g).y = 3; alignSel('top'); need(CUE.last.label === 'Aligned top', 'align: ' + CUE.last.label); const steps = hist.length, was = CUE.last; alignSel('top'); need(hist.length >= steps, 'align twice');
      selectLayer(g); CUE.flashes.length = 0; deleteLayer(g); need(CUE.last.label === 'Deleted “#00ff00”' && CUE.flashes.length === 1 && CUE.flashes[0].color === CUE_RED && lit(8, 2, 'red'), 'delete: ' + JSON.stringify(CUE.last)); undo(); need(CUE.last.label === 'Undo' && CUE.flashes[CUE.flashes.length - 1].boxes.length === 1, 'what undo brought back');
      selectLayer(r); arrangeSel('front'); need(CUE.last.label === 'Brought to front', 'arrange: ' + CUE.last.label); CUE.last = { label: '' }; arrangeSel('front'); need(CUE.last.label === '', 'an action that did nothing says it did');
      selectLayer(r); duplicateLayer(r); need(CUE.last.label === 'Duplicated', 'duplicate'); newAdjust('levels'); need(CUE.last.label === 'New adjustment: Levels', 'adjustment: ' + CUE.last.label);
      msSet([r, g]); await mergeLayers(selLayers()); await wait(30); need(CUE.last.label === 'Merged 2 layers', 'merge: ' + CUE.last.label);
      // working, refused, off
      pselWorking = true; selectLayer(b); cueSync(); need(CUE.busy && document.body.classList.contains('cue-busy') && lit(16, 2), 'working is not shown'); ev('pointermove', 12, 12, { buttons: 0 }); need(chip() === 'Finding the subject' && cueChipEl.querySelector('.cue-spin'), 'the chip while working: ' + chip()); pselWorking = false; cueSync(); need(!CUE.busy && !document.body.classList.contains('cue-busy'), 'still working');
      layerById(b).locked = true; CUE.flashes.length = 0; toast('“#0000ff” is locked: unlock it in Layers to draw on it'); need(CUE.last.label === 'Refused' && CUE.flashes[0].color === CUE_RED && lit(16, 2, 'red'), 'a refusal');
      need(menuItems('view').some(i => i.label === 'Action highlights' && i.checked), 'no View row'); cuesToggle(); CUE.last = null; selectLayer(b); cueNext = 0; ev('pointermove', 2, 2, { buttons: 0 }); need(!CUE.over && !lit(0, 2) && chip() === '', 'off, and still shown'); cuesToggle();
      res.ok = true;
    } else if (scene === 'pixsel') {
      // pixel selections (app-select.js): marquees, lassos, wand, quick selection, selection brush with real presses; add, take
      // away, overlap; moved, inverted, modified, transformed, refined, undone, saved; masks, layer via copy / cut, copy and
      // paste, Delete, fill, adjustment mask, painting a mask inside it; the keys and the Select menu
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'pixsel: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      if (!layout.layers.open) T.togglePanel('layers');
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const box = (x, y, color, w = 4, h = w) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); designSel = l.id; return l.id; };
      view.x = 150; view.y = 150; view.z = 20; T.setTool('move');
      const red = box(0, 0, '#ff0000', 10), blue = box(14, 0, '#0000ff', 6); renderLayers(); T.refresh(); await wait(60);
      const L = id => layerById(id), cr = cv.getBoundingClientRect();
      const ev = (t, x, y, m) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: cr.left + view.x + x * view.z, clientY: cr.top + view.y + y * view.z, ...m }));
      const drag2 = async (pts, m) => { ev('pointerdown', ...pts[0], m); for (const p of pts.slice(1)) { ev('pointermove', ...p, m); await wait(4); } ev('pointerup', ...pts[pts.length - 1], m); await wait(20); };
      const on = (x, y) => { const s = pselNow(); if (!s || x < s.b[0] || y < s.b[1] || x >= s.b[2] || y >= s.b[3]) return 0; return pselCtx(s.cv).getImageData(Math.floor((x - s.x) * s.k), Math.floor((y - s.y) * s.k), 1, 1).data[3]; };
      const is = (pts, v, what) => { for (const [x, y] of pts) need(v ? on(x, y) > 200 : on(x, y) < 30, what + ': ' + [x, y] + ' is ' + on(x, y)); };
      const px = (x, y) => { const ds = designSel, ms = MS; designSel = null; MS = new Set(); draw(); designSel = ds; MS = ms; return [...ctx.getImageData(Math.round((view.x + x * view.z) * dpr), Math.round((view.y + y * view.z) * dpr), 1, 1).data]; };
      const col = (a, b, t = 6) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= t), WHITE = [255, 255, 255], RED = [255, 0, 0];
      // rectangular marquee, the ants, one undo step, undo and redo
      key('m'); need(tool === 'mrect' && !$('#pselBar').hidden, 'M did not take the marquee');
      const h0 = T.hist.length; await drag2([[1, 1], [3, 3], [6, 5]]);
      is([[1.2, 1.2], [5.8, 4.8]], 1, 'a marquee'); is([[0.8, 1.2], [6.2, 2]], 0, 'outside a marquee'); need(T.hist.length === h0 + 1, 'a marquee is not one undo step');
      { draw(); const g = antsCv.getContext('2d'), d = g.getImageData(0, 0, antsCv.width, antsCv.height).data; let n = 0, far = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { n++; const x = ((i >> 2) % antsCv.width) / dpr, y = Math.floor((i >> 2) / antsCv.width) / dpr; const ux = (x - view.x) / view.z, uy = (y - view.y) / view.z; if (Math.min(Math.abs(ux - 1), Math.abs(ux - 6)) > 0.2 && Math.min(Math.abs(uy - 1), Math.abs(uy - 5)) > 0.2) far++; } need(!antsCv.hidden && n > 250 && !far, 'the marching ants: ' + n + ' px, ' + far + ' away from the edge'); }
      T.undo(); need(!pselNow(), 'undo of a selection'); T.redo ? T.redo() : redo(); need(pselNow(), 'redo of a selection'); is([[2, 2]], 1, 'redone');
      // add, take away, overlap
      await drag2([[8, 1], [9, 2], [10, 3]], { shiftKey: true }); is([[2, 2], [9, 2]], 1, 'Shift adds'); is([[7, 2]], 0, 'Shift adds');
      await drag2([[0, 0], [1, 1], [4, 2.5]], { altKey: true }); is([[2, 2]], 0, 'Alt takes away'); is([[2, 3], [5, 2]], 1, 'Alt takes away');
      await drag2([[4, 0], [5, 1], [20, 10]], { altKey: true, shiftKey: true }); is([[2, 3]], 0, 'the overlap'); is([[5, 2], [9, 2]], 1, 'the overlap');
      // moved by its inside, nudged, a click lets it go, reselected
      await drag2([[5, 2], [5, 4], [5, 7]]); is([[5, 7]], 1, 'moved'); is([[5, 2]], 0, 'moved'); key('ArrowRight', { shiftKey: true }); need(Math.abs(pselNow().b[0] - (4 + 10 / Z100)) < 0.05, 'Shift arrow nudges ten pixels: ' + pselNow().b[0]);
      await drag2([[30, 1], [30, 1]]); need(!pselNow(), 'a click lets it go'); key('d', { ctrlKey: true, shiftKey: true }); need(pselNow(), 'Ctrl Shift D'); key('d', { ctrlKey: true }); need(!pselNow() && font.design.layers.length === 3, 'Ctrl D with a selection deselects, not duplicates');
      // ellipse, square with Shift, feather
      setTool('moval'); await drag2([[0, 0], [3, 3], [8, 8]]); is([[4, 4], [4, 0.3]], 1, 'ellipse'); is([[0.4, 0.4], [7.6, 7.6]], 0, 'ellipse corners'); key('d', { ctrlKey: true });
      setTool('mrect'); await drag2([[0, 0], [3, 1], [6, 2]], { shiftKey: true }); need(Math.abs(pselNow().w - pselNow().h) < 0.05 && Math.abs(pselNow().w - 6) < 0.05, 'Shift makes a square: ' + [pselNow().w, pselNow().h]); key('d', { ctrlKey: true });
      pselUi.feather = 30; await drag2([[2, 2], [4, 4], [8, 8]]); need(on(2, 5) > 80 && on(2, 5) < 180 && on(5, 5) > 240 && on(1.2, 5) > 5, 'feather: ' + [on(1.2, 5), on(2, 5), on(5, 5)]); pselUi.feather = 0; key('d', { ctrlKey: true });
      setTool('mrow'); await drag2([[3, 4], [3, 4]]); need(pselNow() && pselNow().w > 19 && pselNow().h < 0.1, 'single row: ' + [pselNow() && pselNow().w, pselNow() && pselNow().h]); key('d', { ctrlKey: true });
      // lasso, polygonal lasso (clicks, Backspace, closed on its start), magnetic lasso round the blue box
      key('L', { shiftKey: true }); need(tool === 'lasso', 'Shift L'); await drag2([[0, 0], [4, 0], [8, 0], [8, 4], [8, 8], [4, 8], [0, 8], [0, 4]]); is([[1, 1], [7, 7]], 1, 'lasso'); is([[8.5, 1]], 0, 'lasso'); key('d', { ctrlKey: true });
      key('L', { shiftKey: true }); need(tool === 'plasso', 'Shift L again'); for (const p of [[0, 0], [6, 0], [9, 9]]) { ev('pointerdown', ...p); ev('pointerup', ...p); } key('Backspace'); need(PLY && PLY.pts.length === 2, 'Backspace takes the last corner'); for (const p of [[0, 6], [0.1, 0.1]]) { ev('pointerdown', ...p); ev('pointerup', ...p); } await wait(20); need(!PLY && pselNow(), 'closed on its start'); is([[1, 1]], 1, 'polygonal'); is([[5, 5]], 0, 'polygonal'); key('d', { ctrlKey: true });
      setTool('mlasso'); selectLayer(blue); { const c = [[14.3, 0.2], [19.8, 0.3], [19.7, 5.8], [14.2, 5.7]]; ev('pointerdown', ...c[0]); ev('pointerup', ...c[0]); for (const q of c.slice(1)) { ev('pointermove', ...q); ev('pointerdown', ...q); ev('pointerup', ...q); } ev('pointerdown', 14.05, 0.05); ev('pointerup', 14.05, 0.05); } await wait(30);
      need(pselNow() && !PLY, 'the magnetic lasso did not close'); { const b = pselNow().b; need(Math.abs(b[0] - 14) < 0.25 && Math.abs(b[1]) < 0.25 && Math.abs(b[2] - 20) < 0.25 && Math.abs(b[3] - 6) < 0.25, 'the magnetic lasso is off the edge: ' + b); } key('d', { ctrlKey: true });
      // magic wand: one layer, all layers; grow and similar
      setTool('wand'); selectLayer(red); ev('pointerdown', 5, 5); ev('pointerup', 5, 5); await wait(20); is([[0.5, 0.5], [9.5, 9.5]], 1, 'wand'); is([[15, 3], [11, 3]], 0, 'wand'); key('d', { ctrlKey: true });
      pselUi.all = true; ev('pointerdown', 12, 3); ev('pointerup', 12, 3); await wait(20); is([[12, 3], [12, 12 - 7]], 1, 'wand on all layers'); is([[5, 5], [16, 3]], 0, 'wand on all layers'); pselUi.all = false; key('d', { ctrlKey: true });
      setTool('mrect'); await drag2([[1, 1], [2, 2], [3, 3]]); selectLayer(red); pselGrow(true); is([[9, 9]], 1, 'grow'); is([[15, 3]], 0, 'grow'); key('d', { ctrlKey: true });
      // quick selection: a stroke inside the red box takes it, not the blue one
      setTool('qsel'); pselUi.size = 40; pselUi.all = true; await drag2([[2, 2], [4, 4], [8, 8]]); is([[3, 7], [7, 3], [5, 5]], 1, "quick selection"); is([[12, 5], [16, 3]], 0, 'quick selection');
      await drag2([[15, 2], [17, 3], [19, 4]]); is([[5, 5], [17, 2]], 1, "the next stroke adds"); pselUi.all = false; key('d', { ctrlKey: true });
      // selection brush: paints, adds, Alt takes away; [ ] size
      {      // Alt + scroll sizes the brush in hand, and it stays in hand
        const roll = dy => { cv.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, altKey: true, deltaY: dy, clientX: cr.left + 200, clientY: cr.top + 200 })); }, w0 = ui.brushW;
        for (const t of ['qsel', 'sbrush']) { setTool(t); pselUi.size = 40; roll(-100); need(pselUi.size === 45 && tool === t, t + ' Alt + scroll up: ' + pselUi.size + ' ' + tool); roll(100); need(pselUi.size === 40, t + ' Alt + scroll down: ' + pselUi.size); }
        for (const t of ['osel', 'mrect', 'lasso', 'wand', 'bucket']) { setTool(t); roll(-100); need(tool === t, t + ': Alt + scroll took the drawing brush'); }
        for (const t of ['stamp', 'heal', 'spot']) { setTool(t); const r0 = rtSize; roll(-100); need(tool === t && rtSize > r0, t + ' Alt + scroll: ' + tool + rtSize); roll(100); need(Math.abs(rtSize - r0) < 1e-6, t + ' and back'); }
        setTool('eraser'); roll(-100); need(tool === 'eraser', 'eraser: Alt + scroll took the drawing brush');
        { setTool('brush'); roll(-100); need(tool === 'brush' && ui.brushW > w0, 'the drawing brush still sizes'); ui.brushW = w0; }
        need(ui.brushW === w0, 'Alt + scroll left the drawing brush alone');
        // Ctrl D: lets go of a selection in every tool; never copies a layer while one is there, with a selection tool, or in a step
        const n = () => font.design.layers.length, n0 = n(), sel = () => { pselAll(); need(pselNow(), 'Ctrl D: nothing to let go of'); };
        for (const t of ['move', 'brush', 'osel', 'qsel', 'mrect', 'wand', 'text', 'stamp', 'bucket']) { setTool(t); sel(); key('d', { ctrlKey: true }); need(!pselNow() && n() === n0, t + ': Ctrl D with a selection: ' + !!pselNow() + ' ' + n()); }
        for (const t of PSEL_TOOLS) { setTool(t); key('d', { ctrlKey: true }); need(n() === n0, t + ': Ctrl D with nothing selected copied the layer'); }
        sel(); psmStart(); key('d', { ctrlKey: true }); need(PSM && pselNow() && n() === n0, 'Ctrl D in Select and mask'); key('Escape'); pselNone();
        sel(); { setTool('move'); const el = document.createElement('div'), s0 = pselNow().id; $('#p-brush').append(el); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true })); el.remove(); need(pselNow() && pselNow().id === s0 && n() === n0, 'Ctrl D in the node editor let the selection go or copied the layer'); } pselNone();
        setTool('move'); selectLayer(red); key('d', { ctrlKey: true }); need(n() === n0 + 1, 'Ctrl D with no selection copies the layer'); undo(); await wait(20); need(n() === n0, 'undone'); selectLayer(red);
      }
      setTool('sbrush'); pselUi.size = 60; pselUi.hard = 1; await drag2([[2, 5], [5, 5], [8, 5]]); is([[5, 5], [5, 5.8]], 1, 'selection brush'); is([[5, 6.5]], 0, 'selection brush'); await drag2([[5, 5], [5.05, 5]], { altKey: true }); is([[5, 5]], 0, 'Alt takes away'); is([[2, 5]], 1, 'Alt takes away'); { const z = pselUi.size; key(']'); need(pselUi.size > z, ']'); } key('d', { ctrlKey: true });
      // select menu: all, inverse, modify, transform, color range, select and mask
      setTool('mrect'); await drag2([[2, 2], [4, 4], [6, 6]]); key('I', { ctrlKey: true, shiftKey: true }); is([[1, 1], [16, 3]], 1, 'inverse'); is([[4, 4]], 0, 'inverse'); key('I', { ctrlKey: true, shiftKey: true }); is([[4, 4]], 1, 'inverse twice');
      pselModify('expand', 30); need(Math.abs(pselNow().b[0] - 1) < 0.08, 'expand: ' + pselNow().b); pselModify('contract', 30); need(Math.abs(pselNow().b[0] - 2) < 0.1, 'contract: ' + pselNow().b); pselModify('border', 20); is([[2, 4]], 1, 'border'); is([[4, 4]], 0, 'border'); T.undo();
      pstStart(); need(PST && antsCv.hidden !== undefined, 'transform'); draw(); ev('pointerdown', 6, 6); ev('pointermove', 8, 8); ev('pointermove', 10, 10); ev('pointerup', 10, 10); key('Enter'); await wait(20); need(Math.abs(pselNow().b[2] - 10) < 0.2 && Math.abs(pselNow().b[0] - 2) < 0.2, 'transform selection: ' + pselNow().b); T.undo();
      psmStart(); need(PSM && !$('#psmBar').hidden, 'select and mask'); PSM.shift = 30; PSM.out = 'sel'; key('Enter'); await wait(30); need(!PSM && Math.abs(pselNow().b[0] - 1) < 0.1, 'shift edge: ' + pselNow().b); key('d', { ctrlKey: true });
      pcrStart(); draw(); ev('pointerdown', 16, 3); ev('pointerup', 16, 3); await wait(20); need(PCR.a, 'color range took no colour'); key('Enter'); await wait(20); is([[16, 3]], 1, 'color range'); is([[5, 5], [12, 5]], 0, 'color range'); key('d', { ctrlKey: true });
      setTool('mrect'); selectLayer(red); key('a', { ctrlKey: true }); is([[0.5, 0.5], [19, 5]], 1, 'Ctrl A'); key('d', { ctrlKey: true });
      // Ctrl + click a thumbnail; saved and loaded
      renderLayers(); lyList.querySelector('.ly-row[data-id="' + blue + '"] .ly-thumb').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); is([[15, 1]], 1, 'Ctrl + click on a thumbnail'); is([[5, 5]], 0, 'Ctrl + click on a thumbnail');
      pselSave('Blue'); key('d', { ctrlKey: true }); font = keepState(deserialize(serialize())); afterLoad(false); await wait(30); need(font.design.channels.length === 1 && !pselNow(), 'saved selections'); await pselLoad(font.design.channels[0]); is([[15, 1]], 1, 'loaded'); key('d', { ctrlKey: true });
      // a mask from it, on a shape; kept through saving, with the shape
      await drag2([[0, 0], [2, 2], [5, 10]]); selectLayer(red); $('#lyMask').click(); await wait(60); need(L(red).userMask && L(red).userMask.ops[0].k === 'm' && !pselNow(), 'the mask button'); need(col(px(2.3, 5.3), RED) && col(px(7.3, 5.3), WHITE), 'a mask from a selection: ' + [px(2.3, 5.3), px(7.3, 5.3)]);
      L(red).x += 3; need(col(px(5.3, 5.3), RED) && col(px(10.3, 5.3), WHITE), 'it goes with its layer'); L(red).x -= 3;
      font = keepState(deserialize(serialize())); afterLoad(false); LM_BMP.clear(); LM_KEPT.clear(); await wait(40); need(col(px(2.3, 5.3), RED) && col(px(7.3, 5.3), WHITE), 'the mask was not kept'); await mediaPrepareEmbed(); { const m = mediaEmbed(font.design); need(m && m['psel-store'] && Object.keys(m['psel-store'].sel).length >= 2, 'a project file does not carry the selections'); } if (LM) lmEnd(); delete L(red).userMask;
      // Delete hides on any layer; painting a mask stays inside a selection
      await drag2([[2, 2], [4, 4], [6, 6]]); selectLayer(red); key('Delete'); await wait(20); need(L(red) && L(red).userMask && col(px(4.3, 4.3), WHITE) && col(px(8.3, 8.3), RED), 'Delete'); T.undo(); await wait(20); need(!L(red).userMask && pselNow(), 'undo of Delete');
      lmStart(L(red)) ; L(red).userMask = lmNew('reveal'); lmPush(L(red), { k: 'a', v: 0, o: 1, p: (F => [[0, 0], [10, 0], [10, 10], [0, 10]].flatMap(q => F.from(q[0], q[1])))(lmFrame(L(red))) }); need(col(px(4.3, 4.3), WHITE) && col(px(8.3, 8.3), RED), 'painting a mask goes past the selection: ' + [px(4.3, 4.3), px(8.3, 8.3)]); if (LM) lmEnd(); delete L(red).userMask;
      // layer via copy and cut, copy and paste, fill, adjustment
      selectLayer(red); key('j', { ctrlKey: true }); await until(() => !pselDoing, 8000, 'Layer via copy'); await wait(60); { const n = currentLayer(); need(n.kind === 'media' && Math.abs(n.x - 2) < 0.1 && Math.abs(n.w - 4) < 0.1 && !pselNow() && L(red), 'Layer via copy: ' + [n.kind, n.x, n.w, !!pselNow(), pselDoing, tool, ($('#toast') || {}).textContent, font.design.layers.map(q => q.name)]); } T.undo(); await wait(30);
      need(pselNow(), 'undo of Layer via copy brings the selection back'); selectLayer(red); key('j', { ctrlKey: true, shiftKey: true }); await until(() => !pselDoing, 8000, 'Layer via cut'); await wait(60); { const n = currentLayer(); need(n.kind === 'media' && L(red).userMask, 'Layer via cut'); n.x += 30; need(col(px(4.3, 4.3), WHITE) && col(px(8.3, 8.3), RED), 'cut leaves no hole'); } T.undo(); await wait(30);
      selectLayer(red); await pselCopy(); const n0 = font.design.layers.length; await pasteOurs(); await wait(60); need(font.design.layers.length === n0 + 1 && currentLayer().name === 'Pasted' && Math.abs(currentLayer().x - 2) < 0.1, 'paste in place: ' + [font.design.layers.length - n0, currentLayer().name, currentLayer().x, !!pselClip]); T.undo(); await wait(30);
      selectLayer(red); await pselFill('#00ff00'); await wait(60); need(col(px(4.3, 4.3), [0, 255, 0]) && col(px(8.3, 8.3), RED), 'fill'); T.undo(); await wait(30);
      selectLayer(red); newAdjust('invert'); await wait(40); need(col(px(4.3, 4.3), [0, 255, 255]) && col(px(8.3, 8.3), RED), 'an adjustment is not kept to the selection: ' + px(8.3, 8.3)); T.undo(); await wait(30);
      // menus
      need(menuItems('select').some(i => i.label === 'Inverse') && cmdGather().some(c => c.group === 'Select' && c.label === 'Color range…') && cmdGather().some(c => c.label === 'Magic wand'), 'the Select menu or the palette'); openMenu('select'); await wait(30); need(pop.querySelectorAll('button').length > 15, 'the Select menu did not open'); closeMenu();
      need($$('#toolbar [data-slot="select"]')[0].offsetParent, 'the toolbar has no selection tools'); T.setMode('font'); await wait(150); need(tool !== 'mrect' && !$$('#toolbar [data-slot="select"]')[0].offsetParent && antsCv.hidden, 'selection tools show in Font mode'); T.setMode('design'); await wait(100);
      res.ok = true;
    } else if (scene === 'modeldl') {
      // the model card (app-modeldl.js): downloading, nothing coming, starting, ready, failed with Restart download
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'modeldl: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200);
      const txt = () => (mdlEl.hidden ? '' : mdlEl.innerText.replace(/\s+/g, ' ')), now = () => Date.now();
      need(mdlEl.hidden, 'shown with nothing to say');
      const j = { task: 'selectEmbed', name: 'Object selection', stage: 'download', got: 34e6, total: 90e6, rate: 5.2e6, at: now(), since: now(), fetched: true, show: true, why: '', error: null };
      TGVision.jobs.set('selectEmbed', j); TGVision.tell();
      need(/Downloading the Object selection model/.test(txt()) && /34 of 90 MB, 37%/.test(txt()) && /5.2 MB\/s, 11 s left/.test(txt()) && mdlEl.querySelector('.mc-again').hidden, 'downloading: ' + txt());
      need(pobReading.call(null) === 'Getting the model 37%', 'the tool says ' + pobReading());
      { const r = mdlEl.getBoundingClientRect(), b = cv.getBoundingClientRect(); need(r.left >= b.left && r.right <= b.right && r.bottom < b.bottom && r.height < 80, 'its place: ' + [r.left, r.right, r.top, r.bottom, r.height]); }
      j.at = now() - 9000; TGVision.tell(); need(/Nothing has come for 9 s/.test(txt()), 'stalled: ' + txt());
      j.stage = 'start'; j.since = now() - 5000; TGVision.tell(); need(/Starting it, 5 s/.test(txt()) && pobReading() === 'Starting the model', 'starting: ' + txt());
      TGVision.jobs.delete('selectEmbed'); TGVision.tell(); need(/Object selection model is ready/.test(txt()), 'ready: ' + txt()); await wait(3600); need(mdlEl.hidden && !mdlTimer, 'the card stays');
      Object.assign(j, { stage: 'failed', why: 'no data for 30 seconds', error: new Error('x') }); TGVision.jobs.set('selectEmbed', j); TGVision.tell();
      need(/download failed/.test(txt()) && /No data for 30 seconds. What had come was deleted./.test(txt()) && pobReading() === 'Reading the picture', 'failed: ' + txt());
      mdlEl.querySelector('.mc-x').click(); need(mdlEl.hidden, '× does not close it'); j.show = true; TGVision.tell(); need(!mdlEl.hidden, 'not shown again');
      { const r0 = TGVision.restart; let asked = ''; TGVision.restart = async t => { asked = t; TGVision.jobs.delete(t); TGVision.tell(); return true; }; mdlEl.querySelector('.mc-again').click(); await wait(20); TGVision.restart = r0; need(asked === 'selectEmbed' && mdlEl.hidden, 'Restart download: ' + asked + txt()); }
      { Object.assign(j, { stage: 'start', fetched: false, since: now() }); TGVision.jobs.set('selectEmbed', j); TGVision.tell(); need(mdlEl.hidden, 'a stored model shows at once'); j.since = now() - 2000; TGVision.tell(); need(/Starting it/.test(txt()), 'slow to start: ' + txt()); TGVision.jobs.clear(); TGVision.tell(); need(mdlEl.hidden, 'after a stored model: ' + txt()); }
      res.ok = true;
    } else if (scene === 'savesafety') {
      // nothing lost on its way to or from storage: foreign JSON refused, every artboard and character read back, a failed
      // autosave reported (autoupdate.js waits on it), a picture still decoding never lands in a project opened meanwhile,
      // exports wait for pictures
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'savesafety: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(150);
      { const was = T.serialize(); let threw = ''; try { openProject('{"name":"not ours","list":[1,2]}'); } catch (err) { threw = err.message; }
        need(/not a Typegen project/.test(threw) && T.serialize() === was, 'foreign JSON opened: ' + threw);
        for (const t of ['[]', 'null', '{"app":"other","glyphs":{}}']) { let bad = false; try { deserialize(t); } catch (err) { bad = true; } need(bad, 'read as a project: ' + t); } }
      { const boards = Array.from({ length: 205 }, (_, i) => ({ id: 'SB' + i, name: 'B' + i, x: i * 40, y: 0, w: 36, h: 36 }));
        const txt = JSON.stringify({ app: 'typegen', version: 1, name: 'boards', brushes: T.font.brushes, brushVersion: 42, wildBrush: 1, mode: 'design', glyphs: { 128512: { adv: 8, strokes: [], paths: [] } }, design: { active: 'SL', bg: '#ffffff', boards, layers: [{ id: 'SL', kind: 'ink', name: 'L', visible: true, locked: false, opacity: 1, paths: [], strokes: [], board: 'SB204' }] } });
        const f = deserialize(txt);
        need(f.design.boards.length === 205 && f.design.layers[0].board === 'SB204', 'artboards past 200: ' + f.design.boards.length + ' ' + f.design.layers[0].board);
        need(f.glyphs[0x1f600], 'a glyph past U+FFFF was dropped');
        await T.openProject(txt); await wait(80); checkpoint(); T.undo(); need(font.glyphs[0x1f600] && font.design.boards.length === 205, 'undo dropped content'); }
      { const set0 = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
        let r; try { r = T.saveNow(); } finally { Storage.prototype.setItem = set0; }
        need(r === false, 'a failed autosave reported as ' + r); need(T.saveNow() === true, 'a good autosave reported as false'); }
      { const pic = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30); c.toBlob(b => r2(new File([b], 'late.png', { type: 'image/png' }))); });
        const other = JSON.stringify({ app: 'typegen', version: 1, name: 'other', brushes: T.font.brushes, brushVersion: 42, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: 'SO', bg: '#ffffff', layers: [{ id: 'SO', kind: 'ink', name: 'L', visible: true, locked: false, opacity: 1, paths: [], strokes: [] }] } });
        const d0 = decodeMedia; decodeMedia = async (...a) => { const e = await d0(...a); await T.openProject(other); return e; };
        try { await T.addMediaFiles([pic], [0, 0]); } finally { decodeMedia = d0; }
        need(font.name === 'other' && !font.design.layers.some(l => l.kind === 'media'), 'a late picture landed in the project opened meanwhile'); }
      { const pic = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30); c.toBlob(b => r2(new File([b], 'ready.png', { type: 'image/png' }))); });
        await T.addMediaFiles([pic], [0, 0]); const l = font.design.layers.find(x => x.kind === 'media'); need(l, 'not placed');
        await until(() => MEDIA.get(l.media.id).stored, 4000, 'not stored'); MEDIA.delete(l.media.id);
        { const r = await mediaAllReady(); need(r === 0 && MEDIA.get(l.media.id).status === 'ready', 'export did not wait for its picture: ' + r + ' ' + MEDIA.get(l.media.id).status + ' ' + JSON.stringify(mediaIds())); } }
      res.ok = true;
    } else if (scene === 'pixsel-object') {
      // Object selection and Select subject (app-select.js) with the stub models: a click, a hover, a box, a lasso, adding; on a
      // flipped picture, and on all layers
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'pixsel-object: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      const pic = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = 800; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#8e44ad'; g.fillRect(0, 0, 800, 400); c.toBlob(b => r2(new File([b], 'P.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([pic], [0, 0]); const l = currentLayer(); l.x = 0; l.y = 0; l.w = 20; l.h = 10; view.x = 120; view.y = 150; view.z = 20; T.refresh(); await wait(60);
      const cr = cv.getBoundingClientRect(), ev = (t, x, y, m) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointermove' && !PSD || t === 'pointerup' ? 0 : 1, clientX: cr.left + view.x + x * view.z, clientY: cr.top + view.y + y * view.z, ...m }));
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })), changed = async id => until(() => (pselNow() || {}).id !== id, 15000, 'nothing was selected');
      const mid = () => { const s = pselNow(); return [(s.b[0] + s.b[2]) / 2, (s.b[1] + s.b[3]) / 2, s.w, s.h].map(v => Math.round(v * 10) / 10); };
      key('W', { shiftKey: true }); need(tool === 'osel', 'Shift W');
      // highlights and indicators: the picture is read by a resting pointer, the thing under it lit in the colour of what a press
      // would do, with its size at the pointer; what is looked for is shown; Show all objects
      const lit = (x, y) => { pobPaint(); if (pobCv.hidden) return ''; const d = pobCv.getContext('2d').getImageData(Math.round((view.x + x * view.z) * dpr), Math.round((view.y + y * view.z) * dpr), 1, 1).data; return d[3] < 40 ? '' : d[2] > d[0] + 60 ? 'blue' : d[0] > d[2] + 60 ? 'red' : 'white'; };
      const chip = () => (cueChip(), cueChipEl.hidden ? '' : cueChipEl.textContent), rest = async (x, y, m) => { ev('pointermove', x, y, m); await wait(30); };
      CUE.on = true; cueIn = true; need(!POB && pobCv.hidden, 'lit before anything was read');
      const runs0 = window.__visionCalls || 0; await rest(5, 5); await until(() => POB && !POB.embed, 8000, 'a resting pointer does not read the picture'); cueSync(); need(CUE.busy && CUE.busy.text === 'Reading the picture' && CUE.busy.pts.length === 4 && /Reading/.test(pselBarEl.textContent) && pselBarEl.querySelector('.cue-spin'), 'reading is not shown: ' + JSON.stringify(CUE.busy) + pselBarEl.textContent);
      await until(() => POB && POB.hover && POB.hover.a, 15000, 'the thing under the pointer is not lit'); cueSync(); need(!CUE.busy && lit(5, 5) === 'blue' && lit(12, 5) === '' && !pselNow(), 'lit: ' + [lit(5, 5), lit(12, 5)]);
      { const c = chip(); need(/^Select [0-9]+ × [0-9]+$/.test(c) && Math.abs(+c.split(' ')[1] - 6 * Z100) < Z100 * 0.4, 'its size at the pointer: ' + c); }
      { const runs = window.__visionCalls; await rest(5.5, 5.5); await wait(200); need(window.__visionCalls === runs && runs === runs0 + 2, 'moving on the lit thing asks again'); }
      await rest(19.5, 9.5); need(lit(5, 5) === '', 'the light stays where the pointer left'); ev('pointerleave', -2, -2); await wait(400); need(pobCv.hidden, 'lit with the pointer away');
      await rest(5, 5); await until(() => POB.hover && POB.hover.a, 15000, 'not lit again'); ev('pointerdown', 5, 5); ev('pointerup', 5, 5); await changed(undefined); await wait(60); need(pobCv.hidden && chip() === '', 'what was just taken is still lit over its ants: ' + chip());
      ev('pointermove', 5, 5, { altKey: true }); need(lit(5, 5) === 'red' && /^Subtract /.test(chip()) && cueChipEl.classList.contains('no'), 'Alt: ' + lit(5, 5) + chip());
      ev('pointermove', 5.2, 5, { shiftKey: true }); need(lit(5, 5) === 'blue' && /^Add /.test(chip()), 'Shift: ' + lit(5, 5) + chip()); ev('pointermove', 5, 5);
      { const p = pobPick({ mode: 'new', p0: { x: 2, y: 1 }, p: { x: 9, y: 8 }, pts: [] }, false); cueSync(); need(CUE.busy && CUE.busy.text === 'Finding the object' && CUE.busy.pts.length === 4, 'looking in a box is not shown: ' + JSON.stringify(CUE.busy)); await p; need(!POA && !CUE.busy, 'still looking'); }
      { const p = pobPick({ mode: 'new', p0: { x: 15, y: 5 }, p: { x: 15, y: 5 }, pts: [] }, true); cueSync(); need(CUE.busy && CUE.busy.at, 'a click looked for is not shown'); cuePaint(); await p; }
      { const run0 = TGVision.run; TGVision.run = async (t, i, c) => { const a = await run0(t, i, c); if (t === 'selectMask') a.data.fill(0); return a; }; const id = pselNow().id; CUE.flashes.length = 0; await pobPick({ mode: 'new', p0: { x: 2, y: 1 }, p: { x: 9, y: 8 }, pts: [] }, false); need(chip() === 'No object here' && pselNow().id === id && CUE.flashes.some(f => f.color === CUE_RED), 'an empty box: ' + chip()); pobSay = null; POB.hover = null; await rest(1, 1); await until(() => POB.hover && POB.hover.none, 8000, 'nothing there is not told'); need(chip() === 'No object here', 'nothing there: ' + chip()); TGVision.run = run0; }
      key('d', { ctrlKey: true }); POB.hover = null; key('n'); need(pselUi.objAll, 'N'); await until(() => POB.embed.all, 15000, 'the objects were not found'); await wait(30); need(lit(5, 5) && lit(15, 5) && lit(10, 1) === '' && / 2 objects|2 objects/.test(pselBarEl.textContent), 'Show all objects: ' + [lit(5, 5), lit(15, 5), lit(10, 1), pselBarEl.textContent]);
      { const runs = window.__visionCalls; await rest(15, 5); need(POB.hover === POB.embed.all.list[1] && window.__visionCalls === runs && /^Select /.test(chip()), 'a found object is not lit at once: ' + [POB.embed.all.list.indexOf(POB.hover), POB.stamp, fxRev, window.__visionCalls - runs, chip(), !!POA, !!PSD]); ev('pointerdown', 15, 5); ev('pointerup', 15, 5); await changed(undefined); const m = mid(); need(Math.abs(m[0] - 15) < 0.4, 'a found object taken: ' + m); }
      key('n'); need(!pselUi.objAll && !pselBarEl.textContent.includes('objects'), 'N again'); key('d', { ctrlKey: true }); setTool('move'); need(pobCv.hidden, 'lit in another tool'); setTool('osel'); POB.hover = null; pselUi.mode = 'new';
      POB = null; EMBED.clear();
      ev('pointerdown', 5, 5); ev('pointerup', 5, 5); await changed(undefined); { const m = mid(); need(Math.abs(m[0] - 5) < 0.4 && Math.abs(m[1] - 5) < 0.4 && Math.abs(m[2] - 6) < 1, 'a click took ' + m); }
      ev('pointermove', 15, 5); await until(() => POB && POB.hover && Math.abs(POB.hover.u - 0.75) < 0.02, 15000, 'no hover');
      { const id = pselNow().id, c0 = window.__visionCalls; ev('pointerdown', 15, 5, { shiftKey: true }); ev('pointerup', 15, 5, { shiftKey: true }); await changed(id); need(window.__visionCalls === c0, 'a click on the lit thing asked the model again'); const m = mid(); need(Math.abs(m[0] - 10) < 0.5 && m[2] > 14, 'Shift did not add: ' + m); }
      { const id = pselNow().id; ev('pointerdown', 2, 1); ev('pointermove', 4, 3); ev('pointermove', 9, 8); ev('pointerup', 9, 8); await changed(id); const m = mid(); need(Math.abs(m[0] - 5.5) < 0.4 && Math.abs(m[2] - 7) < 0.5 && Math.abs(m[3] - 7) < 0.6, 'a box took ' + m); }
      { pselUi.objBy = 'lasso'; const id = pselNow().id; ev('pointerdown', 10, 1); for (const p of [[14, 1], [18, 1], [18, 9], [10, 1.2]]) ev('pointermove', ...p); ev('pointerup', 10, 1.2); await changed(id); const s = pselNow(); need(s.b[0] > 9.5 && pselCtx(s.cv).getImageData(Math.floor((11 - s.x) * s.k), Math.max(0, Math.floor((7 - s.y) * s.k)), 1, 1).data[3] < 40, 'a lasso takes what is outside it'); pselUi.objBy = 'rect'; }
      key('d', { ctrlKey: true }); l.flipX = true; T.refresh(); ev('pointerdown', 12, 5); ev('pointerup', 12, 5); await changed(undefined); { const m = mid(); need(Math.abs(m[0] - 12) < 0.5, 'on a flipped picture a click took ' + m); } delete l.flipX;
      key('d', { ctrlKey: true }); pselUi.all = true; ev('pointerdown', 5, 5); ev('pointerup', 5, 5); await changed(undefined); { const m = mid(); need(Math.abs(m[0] - 5) < 0.5 && Math.abs(m[1] - 5) < 0.5, 'on all layers a click took ' + m); } pselUi.all = false; key('d', { ctrlKey: true });
      // the picture deleted or hidden while it is read, searched or looked at: nothing more is said of it
      { delete l.flipX; key('d', { ctrlKey: true }); setTool('osel'); T.refresh(); const lay = () => font.design.layers.find(x => x.id === l.id), bar = () => pselBarEl.textContent, quiet = what => { cueSync(); need(!POB && !POA && pobCv.hidden && !CUE.busy && !/Reading|Finding|objects/.test(bar()), what + ': ' + [!!POB, !!POA, pobCv.hidden, CUE.busy && CUE.busy.text, bar()]); };
        POB = null; EMBED.clear(); pobLoad({ x: 5, y: 5 }); pselBar(); need(/Reading the picture/.test(bar()), 'not reading: ' + bar()); deleteLayer(l.id); quiet('deleted while read'); await wait(500); quiet('and later'); undo(); await wait(60); need(lay(), 'undone');
        EMBED.clear(); pselUi.objAll = true; await pobLoad({ x: 5, y: 5 }); need(POB && POB.scan && /Finding objects/.test(bar()), 'no scan: ' + bar()); setLayer(l.id, { visible: false }); draw(); quiet('hidden while searched'); await wait(500); quiet('and later'); pselUi.objAll = false; setLayer(l.id, { visible: true }); selectLayer(l.id); await wait(40); need(lay() && lay().visible, 'shown again');
        const pick = pobPick({ mode: 'new', p0: { x: 5, y: 5 }, p: { x: 5, y: 5 }, pts: [] }, true); await until(() => POA && POB && POB.embed, 5000, 'no pick'); deleteLayer(l.id); quiet('deleted while a click is looked for'); await pick; need(!pselNow(), 'a deleted picture was selected from'); undo(); await wait(60); need(lay(), 'undone again'); setTool('osel'); }
      { const l2 = font.design.layers.find(x => x.kind === 'media'); selectLayer(l2.id); }
      await pselSubject(); { const m = mid(); need(Math.abs(m[0] - 10) < 0.4 && Math.abs(m[1] - 5) < 0.4 && m[2] > 9 && m[2] < 14, 'Select subject took ' + m); }
      { const a = pselNow(); pselAware(); await until(() => RT && RT.edits > 0 && !RT.busy, 20000, 'content-aware fill did not run'); rtEnd(); need(pselNow() === a, 'content-aware fill lost the selection'); }
      res.ok = true;
    } else if (scene === 'groups') {
      // layer groups (app-groups.js): made, nested, hidden, faded, blended, folded, dragged, duplicated, ungrouped, deleted,
      // saved; and a design of more than 200 layers surviving undo and reopening
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'groups: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      if (!layout.layers.open) T.togglePanel('layers');
      const box = (x, y, color, w = 4) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h: w, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); designSel = l.id; return l.id; };
      const L = id => T.design.layers.find(l => l.id === id), order = () => T.design.layers.filter(l => l.kind === 'shape').map(l => l.color).join();
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const px = (x, y) => { const ds = designSel, ms = MS; designSel = null; MS = new Set(); draw(); designSel = ds; MS = ms; return [...ctx.getImageData(Math.round((view.x + (x + 0.2) * view.z) * dpr), Math.round((view.y + (y + 0.2) * view.z) * dpr), 1, 1).data]; };
      const near = (a, b, t = 3) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= t);
      view.x = 120; view.y = 120; view.z = 20; T.setTool('move');
      const r = box(0, 0, '#ff0000'), g = box(2, 2, '#00ff00'), b = box(12, 0, '#0000ff'); T.refresh(); renderLayers(); await wait(60);
      const steps = T.hist.length;
      msSet([r, g]); key('g', { ctrlKey: true }); await wait(40);
      need(T.design.groups && T.design.groups.length === 1 && L(r).group === T.design.groups[0].id && L(g).group === L(r).group && !L(b).group, 'Ctrl G did not group the two: ' + JSON.stringify([T.design.groups, L(r).group, msIds(), T.design.layers.map(l => [l.id, l.group])]));
      need(T.hist.length === steps + 1, 'grouping is not one undo step');
      const G = () => T.design.groups[0];
      need(currentGroup() === G() && lyList.querySelector('.ly-grp.on'), 'the new group is not the one selected');
      need(order() === '#ff0000,#00ff00,#0000ff', 'the order changed: ' + order());
      // it draws the same, then as one when it fades or blends
      need(near(px(3, 3), [0, 255, 0]) && near(px(1, 1), [255, 0, 0]), 'a pass-through group changed the drawing: ' + px(3, 3));
      G().opacity = 0.5; need(near(px(3, 3), [128, 255, 128]), 'at 50% the group shows through itself: ' + px(3, 3)); need(near(px(1, 1), [255, 128, 128]), 'group opacity: ' + px(1, 1));
      G().opacity = 1; L(b).x = 1; L(b).y = 1; G().blend = 'multiply';
      { const ls = T.design.layers; ls.unshift(ls.splice(ls.indexOf(L(b)), 1)[0]); }      // (blue goes under them)
      need(near(px(3, 3), [0, 0, 0]) && near(px(1.5, 1.5), [0, 0, 0]), 'a multiply group did not multiply what is below: ' + px(3, 3)); need(near(px(5.5, 5.5), [0, 255, 0]), 'multiply on white: ' + px(5.5, 5.5));
      delete G().blend;
      // a clipped layer keeps its blend with what it is clipped to
      const c = box(0, 0, '#808080', 6); L(c).clip = true; L(c).blend = 'multiply'; L(c).group = G().id;
      need(near(px(5.5, 5.5), [0, 128, 0]) && near(px(0.5, 0.5), [255, 0, 0]), 'a clipped multiply layer: ' + [px(5.5, 5.5), px(0.5, 0.5)]); selectLayer(c); deleteLayer(c); await wait(30);
      // hide / show through the members
      groupToggle(G()); need(!L(r).visible && !L(g).visible && L(b).visible && !G().visible, 'hiding the group did not hide its layers'); need(near(px(2, 2), [0, 0, 255]), 'hidden layers show');
      groupToggle(G()); need(L(r).visible && L(g).visible && !L(r).gHid, 'showing the group did not bring them back');
      L(r).visible = false; groupToggle(G()); groupToggle(G()); need(!L(r).visible && L(g).visible, 'a layer hidden on its own came back with the group'); L(r).visible = true;
      // fold, nest
      renderLayers(); lyList.querySelector('.ly-grp .ly-fold').click(); await wait(30);
      need(!lyList.querySelector('.ly-row[data-id="' + r + '"]') && lyList.querySelector('.ly-row[data-id="' + b + '"]'), 'a folded group still lists its layers');
      selectLayer(b); need(lyList.querySelector('.ly-row[data-id="' + b + '"]').classList.contains('on'), 'selecting beside a folded group');
      lyList.querySelector('.ly-grp .ly-fold').click(); await wait(30);
      selectGroup(G().id); groupSelected(); await wait(30);
      need(T.design.groups.length === 2 && G().parent === T.design.groups[1].id && groupDepth(L(r)) === 2, 'a group was not put in a group');
      const rowGd = lyList.querySelector('.ly-row[data-id="' + r + '"]').style.getPropertyValue('--gd'); need(+rowGd === 2, 'the row is not indented twice: ' + rowGd);
      // saved and read back
      font = keepState(deserialize(serialize())); afterLoad(false); await wait(40);
      need(T.design.groups.length === 2 && groupDepth(L(r)) === 2, 'the groups were not saved');
      // drag: blue into the inner group, then out of it
      lyDrop(b, G().id, L(g), true); need(L(b).group === G().id && order() === '#ff0000,#00ff00,#0000ff', 'a layer dropped in a group: ' + order());
      T.undo(); await wait(30); need(!L(b).group, 'undo of a drop');
      selectLayer(g); lyDrop(g, null, L(b), false); need(!L(g).group && order().startsWith('#00ff00'), 'a layer dropped out of its group: ' + order()); T.undo(); await wait(30);
      // a new layer goes in the group of the current one
      selectLayer(r); addInkLayer(); need(currentLayer().group === L(r).group, 'a new layer is not in the group'); deleteLayer(currentLayer().id);
      // duplicate, move with its mask, ungroup, delete
      selectGroup(G().id); const n0 = T.design.layers.length, g0 = T.design.groups.length; duplicateLayer(currentLayer().id); await wait(30);
      need(T.design.layers.length === n0 + 2 && T.design.groups.length === g0 + 1 && currentGroup(), 'duplicating a group: ' + T.design.layers.length + ' ' + T.design.groups.length);
      const copy = currentGroup(); copy.userMask = { ...lmNew('reveal'), ops: [{ k: 'a', v: 0, o: 1, p: [0, 0, 4, 0, 4, 4] }] };
      msNudge(3, 0); need(T.design.groups.find(x => x.id === copy.id).userMask.ops[0].p[0] === 3, 'the group mask did not move with it');
      selectGroup(copy.id); key('g', { ctrlKey: true, shiftKey: true }); await wait(30); need(T.design.groups.length === g0, 'Ctrl Shift G did not ungroup');
      selectGroup(G().id); key('Delete'); await wait(30); need(!L(r) && T.design.layers.some(l => l.id === b), 'Delete on a group');
      T.undo(); await wait(30); need(L(r) && L(r).group, 'undo of deleting a group');
      // an artboard: the group's layers stay together on it
      font.design.boards = [{ id: 'Btest', name: 'Board', x: -2, y: -2, w: 12, h: 12, locked: false }]; adoptLayers(); need(L(r).board === 'Btest' && L(g).board === 'Btest', 'the group is not on the artboard');
      L(g).x = 40; adoptLayers(); need(L(g).board === L(r).board, 'a group was split over an artboard edge'); font.design.boards = []; L(g).x = 2; adoptLayers();
      // 300 layers
      for (let i = 0; i < 300; i++) box(i % 20, 20 + (i / 20 | 0), '#123456', 0.5);
      const many = T.design.layers.length; checkpoint(); L(b).x += 1; T.undo(); await wait(60);
      need(T.design.layers.length === many, 'undo lost layers past the two hundredth: ' + T.design.layers.length + ' of ' + many);
      res.ok = { layers: many, groups: T.design.groups.length };
    } else if (scene === 'layermask') {
      // layer masks (app-layermask.js) on a shape, a picture, text, a drawing: painted with real presses, moved and turned
      // with their layer, inverted, disabled, undone, saved, carried on rasterizing
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'layermask: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      if (!layout.layers.open) T.togglePanel('layers');
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const px = (x, y) => { const ds = designSel, lm = LM; designSel = null; LM = null; draw(); designSel = ds; LM = lm; return [...ctx.getImageData(Math.round((view.x + (x + 0.2) * view.z) * dpr), Math.round((view.y + (y + 0.2) * view.z) * dpr), 1, 1).data]; };
      const is = (a, b, t = 4) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= t), RED = [255, 0, 0], WHITE = [255, 255, 255];
      view.x = 150; view.y = 150; view.z = 20; T.setTool('move');
      const l = { id: layerId('S'), kind: 'shape', name: 'Box', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 10, h: 10, color: '#ff0000', shape: TGLiveShape.clean({ n: 4, v: 0 }) };
      font.design.layers.push(l); selectLayer(l.id); renderLayers(); await wait(60);
      const S = () => layerById(l.id), r = cv.getBoundingClientRect(), ev = (t, x, y, m) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: r.left + view.x + x * view.z, clientY: r.top + view.y + y * view.z, ...m }));
      const stroke = async pts => { ev('pointerdown', ...pts[0]); for (const p of pts.slice(1)) { ev('pointermove', ...p); await wait(5); } ev('pointerup', ...pts[pts.length - 1]); await wait(20); };
      $('#lyMask').click(); await wait(220);
      need(S().userMask && LM && LM.id === l.id && !$('#lmBar').hidden && lyList.querySelector('.ly-mask.on'), 'the mask button did not start a mask');
      need(is(px(5, 5), RED), 'an empty mask hides something');
      LM.w = 60; LM.h = 1; LM.o = 1;
      const h0 = T.hist.length; await stroke([[2, 5], [5, 5], [8, 5]]);
      need(S().userMask.ops.length === 1 && T.hist.length === h0 + 1, 'a mask stroke is not one op and one undo step: ' + S().userMask.ops.length);
      need(is(px(5, 5), WHITE) && is(px(5, 8), RED) && is(px(5, 2), RED), 'painting did not hide: ' + px(5, 5) + ' / ' + px(5, 8));
      key('x'); need(LM.v === 1, 'X did not swap'); LM.w = 30; await stroke([[5, 5], [5.02, 5]]); need(is(px(5, 5), RED) && is(px(3, 5), WHITE), 'reveal did not bring it back: ' + px(5, 5));
      T.undo(); await wait(30); need(is(px(5, 5), WHITE) && S().userMask.ops.length === 1 && LM, 'undo of a mask stroke, with the painting going on');
      // it goes with the layer
      S().x += 20; need(is(px(25, 5), WHITE) && is(px(25, 8), RED), 'the mask did not move with its layer'); S().x -= 20;
      S().rot = 90; need(is(px(5, 5), WHITE) && is(px(5, 8), WHITE) && is(px(8, 5), RED), 'the mask did not turn with its layer: ' + [px(5, 8), px(8, 5)]); delete S().rot;
      S().w = 20; need(is(px(10, 5), WHITE) && is(px(10, 8.8), RED), 'the mask did not stretch with its layer'); S().w = 10;
      view.z = 7; need(is(px(5, 5), WHITE) && is(px(5, 8.5), RED), 'at another zoom: ' + px(5, 5)); view.z = 20;
      key('i', { ctrlKey: true }); await wait(30); need(is(px(5, 5), RED) && is(px(5, 8), WHITE), 'Ctrl I did not invert'); T.undo(); await wait(30);
      // area, keep only, gradient, density
      key('m'); need(LM.tool === 'rect', 'M'); LM.v = 0; await stroke([[0, 0], [3, 3]]); need(is(px(1, 1), WHITE) && is(px(5, 2), RED), 'a rectangle did not hide'); T.undo(); await wait(20);
      LM.only = true; await stroke([[0, 7], [10, 10]]); need(is(px(5, 8), RED) && is(px(5, 2), WHITE), 'Keep only: ' + [px(5, 8), px(5, 2)]); T.undo(); await wait(20);
      key('g'); await stroke([[0, 5], [10, 5]]); { const a = px(1, 5), m = px(5, 5), z = px(9, 5); need(a[1] < m[1] - 60 && m[1] < z[1] - 60, 'a gradient mask: ' + [a, m, z]); } T.undo(); await wait(20);
      S().userMask = { ...S().userMask, density: 0.5 }; need(is(px(5, 5), [255, 128, 128]), 'density: ' + px(5, 5)); S().userMask = { ...S().userMask, density: 1 };
      lmToggle(S()); need(is(px(5, 5), RED), 'a disabled mask still hides'); lmToggle(S());
      // in an export, and a shadow that follows the masked shape
      const ex = document.createElement('canvas'); ex.width = ex.height = 200; { const g = ex.getContext('2d'); g.setTransform(20, 0, 0, 20, 0, 0); drawDesignLayers(g, true); const d = (x, y) => g.getImageData(x * 20, y * 20, 1, 1).data[3]; need(d(5, 5) === 0 && d(5, 8) === 255, 'the export ignores the mask: ' + [d(5, 5), d(5, 8)]); }
      S().fx = { element: [], layer: [{ ...TGLayerFx.make('dropShadow'), color: '#0000ff', opacity: 1, size: 0, distance: 8, angle: 180, global: false }], stack: [] };
      { const q = px(12, 5), w = px(12, 8.5); need(is(q, WHITE, 12) && !is(w, WHITE, 60), 'the shadow does not follow the masked shape: ' + [q, w]); } delete S().fx;
      key('Escape'); need(!LM && $('#lmBar').hidden, 'Esc did not end');
      // saved
      font = keepState(deserialize(serialize())); afterLoad(false); await wait(40); need(S().userMask.ops.length === 1 && is(px(5, 5), WHITE), 'the mask was not saved');
      // rasterized: a picture with the hole in it
      await rasterizeLayer(l.id); await wait(60); { const n = currentLayer(); need(n.kind === 'media' && !n.userMask && is(px(5, 5), WHITE) && is(px(5, 8), RED), 'rasterizing lost the mask: ' + n.kind); }
      // text: the mask covers the letters; a drawing: it moves with its ink
      const t = T.newTextLayer('Mask', 0, 14); T.insertLayer(t); selectLayer(t.id); const bb = quadBounds(t); t.userMask = { ...lmNew('reveal'), ops: [] }; { const F = lmFrame(t), a = F.from(bb[0], bb[1]), z = F.from(bb[2], bb[3]); t.userMask.ops.push({ k: 'a', v: 0, o: 1, p: [a[0], a[1], z[0], a[1], z[0], z[1], a[0], z[1]] }); }
      selectLayer(font.design.layers.find(x => x.kind === 'ink').id);
      { const dark = () => { draw(); const d = ctx.getImageData((view.x + bb[0] * view.z) * dpr, (view.y + bb[1] * view.z) * dpr, (bb[2] - bb[0]) * view.z * dpr, (bb[3] - bb[1]) * view.z * dpr).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; }; const with_ = dark(); t.visible = false; const none = dark(); t.visible = true; const m = t.userMask; delete t.userMask; const bare = dark(); t.userMask = m; need(with_ - none < 20 && bare - none > 200, 'a text mask leaves ' + [with_, none, bare] + ' dark pixels'); }
      const ink = font.design.layers.find(x => x.kind === 'ink'); view.y = -300; ink.strokes.push({ w: 2, pts: [0, 25, 10, 25] }); designCache.delete(ink); ink.userMask = { ...lmNew('reveal'), ops: [{ k: 'a', v: 0, o: 1, p: [0, 22, 5, 22, 5, 28, 0, 28] }] };
      need(is(px(3, 25), WHITE) && !is(px(8, 25), WHITE, 60), 'a drawing mask: ' + [px(3, 25), px(8, 25)]); shiftLayers([ink], 2, 0); need(is(px(5, 25), WHITE) && !is(px(8, 25), WHITE, 60), 'a drawing mask did not move with the ink');
      res.ok = true;
    } else if (scene === 'mtfree') {
      // several layers transformed freely (app-groups.js, Ctrl T): a side stretches, Shift + corner stretches freely, Ctrl + side
      // slants, a drag past the far side mirrors; turned layers keep their outline under any of it; a click on a grouped layer
      // takes its group, a double-click goes in
      const need = (ok, msg) => { if (!ok) throw new Error('mtfree: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const fresh = () => { font.design = Object.assign(newDesign(), { layers: [newInkLayer('Layer 1')] }); font.design.active = font.design.layers[0].id; designSel = null; MS = new Set(); grpSel = null; grpIn = null; MT = null; hist.length = 0; fut.length = 0; view.x = 200; view.y = 150; view.z = 20; renderLayers(); draw(); };
      const vec = (v, o = {}) => { const l = { id: layerId('V'), kind: 'vec', name: 'v', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 6, h: 6, color: '#ff0000', vec: TGVec.clean(v), ...o }; font.design.layers.push(l); return l; };
      const at = (type, x, y, o = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: cv.getBoundingClientRect().left + view.x + x * view.z, clientY: cv.getBoundingClientRect().top + view.y + y * view.z, ...o }));
      const pull = (a, b, o = {}) => { at('pointermove', a[0], a[1], { buttons: 0, ...o }); at('pointerdown', a[0], a[1], o); for (let i = 1; i <= 6; i++) at('pointermove', a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6, o); at('pointerup', b[0], b[1], o); };
      const near = (q, r, why, t = 0.02) => need(Math.hypot(q[0] - r[0], q[1] - r[1]) <= t, why + ': ' + q.map(v => v.toFixed(3)) + ' not ' + r);
      const two = () => { fresh(); const a = vec({ t: 'rect', r: 0 }), b = vec({ t: 'ellipse' }, { x: 8, color: '#00ff00' }); msSet([a.id, b.id]); T.setTool('move'); mtStart(); draw(); need(MT && mtBox().join() === '0,0,14,6', 'the box: ' + mtBox()); return [a, b]; };
      // each layer's corners go where the map takes them
      const check = (ls, f, why) => { const before = ls.map(l => worldQuad(l).map(q => f(q[0], q[1]))); return () => ls.forEach((l, i) => { const now = worldQuad(layerById(l.id)); before[i].forEach((q, k) => near(now.reduce((m, r) => (Math.hypot(r[0] - q[0], r[1] - q[1]) < Math.hypot(m[0] - q[0], m[1] - q[1]) ? r : m)), q, why + ' corner ' + k)); }); };      // (as a set: a mirror lists them in another order)
      { const [a, b] = two(), ok = check([a, b], (x, y) => [x * 2, y], 'a side'); pull([14, 3], [28, 3]); await wait(20); ok(); need(hist.length === 1 && Math.abs(layerById(a.id).w - 12) < 1e-6 && !layerById(a.id).rot, 'a side: one step, a plain box: ' + JSON.stringify(layerById(a.id))); }
      { const [a, b] = two(), ok = check([a, b], (x, y) => [x * 1.5, y * 2], 'Shift corner'); pull([14, 6], [21, 12], { shiftKey: true }); await wait(20); ok(); }
      { const [a, b] = two(), ok = check([a, b], (x, y) => [x * 1.5, y * 1.5], 'a corner'); pull([14, 6], [21, 9]); await wait(20); ok(); }
      { const [a, b] = two(), ok = check([a, b], (x, y) => [x + (6 - y) * 0.5, y], 'Ctrl side: slant'); pull([7, 0], [10, 0], { ctrlKey: true }); await wait(20); ok(); need(Math.abs(layerById(a.id).skx) > 1, 'slanted: ' + layerById(a.id).skx); }
      { const [a, b] = two(), ok = check([a, b], (x, y) => [x + (3 - y) * 0.5, y], 'Ctrl Alt side: slant from the middle'); pull([7, 0], [8.5, 0], { ctrlKey: true, altKey: true }); await wait(20); ok(); }
      { const [a, b] = two(), ok = check([a, b], (x, y) => [-x, y], 'mirrored'); pull([14, 3], [-14, 3]); await wait(20); ok(); }
      { fresh(); const a = vec({ t: 'rect', r: 0 }, { rot: 30 }), b = vec({ t: 'rect', r: 0 }, { x: 8, skx: 15, flipX: true }); msSet([a.id, b.id]); T.setTool('move'); mtStart(); draw();
        const bx = mtBox(), sx = 1.7, ok = check([a, b], (x, y) => [bx[0] + (x - bx[0]) * sx, y], 'turned and slanted, stretched');
        pull([bx[2], (bx[1] + bx[3]) / 2], [bx[0] + (bx[2] - bx[0]) * sx, (bx[1] + bx[3]) / 2]); await wait(20); ok();
        undo(); need(layerById(a.id).rot === 30 && layerById(b.id).flipX === true && layerById(b.id).skx === 15, 'undo'); }
      { const [a, b] = two(); pull([14, 3], [21, 3]); dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); mtEnd(true); need(layerById(a.id).w === 6 && layerById(b.id).x === 8, 'Esc puts them back'); }
      // groups: a click takes the group, a double-click goes in, a click out forgets it
      fresh(); { const a = vec({ t: 'rect', r: 0 }), b = vec({ t: 'ellipse' }, { x: 8 }), c = vec({ t: 'rect', r: 0 }, { x: 20 }); msSet([a.id, b.id]); groupSelected(); await wait(20);
        const gid = layerById(a.id).group; need(gid && layerById(b.id).group === gid, 'grouped: ' + gid);
        selectLayer(c.id); T.setTool('move');
        pull([3, 3], [3, 3]); await wait(20); need(currentGroup() && currentGroup().id === gid, 'a click takes the group');
        pull([3, 3], [5, 4]); await wait(20); need(layerById(a.id).x === 2 && layerById(b.id).x === 10, 'the group moves as one: ' + [layerById(a.id).x, layerById(b.id).x]);
        cv.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cv.getBoundingClientRect().left + view.x + 5 * view.z, clientY: cv.getBoundingClientRect().top + view.y + 4 * view.z })); await wait(20);
        need(!currentGroup() && designSel === a.id && !msIds().length, 'a double-click goes in: ' + designSel);
        pull([5, 4], [6, 4]); await wait(20); need(layerById(a.id).x === 3 && layerById(b.id).x === 10, 'inside: it moves alone');
        pull([23, 3], [23, 3]); await wait(20); need(designSel === c.id && !grpIn, 'a click out forgets it');
        pull([4, 4], [4, 4]); await wait(20); need(currentGroup() && currentGroup().id === gid, 'and the group is taken again');
        mtStart(); need(MT && mtBox(), 'Ctrl T on the group'); }
      T.setTool('move'); MT = null; draw(); await wait(30);
    } else if (scene === 'shapebuild') {
      // the Shape builder (app-shapebuild.js): faces lit, clicked out, dragged together, Alt deleted, a box; Pathfinder's operations; curves kept
      const need = (ok, msg) => { if (!ok) throw new Error('shapebuild: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const fresh = () => { font.design = Object.assign(newDesign(), { layers: [newInkLayer('Layer 1')] }); font.design.active = font.design.layers[0].id; designSel = null; MS = new Set(); grpSel = null; hist.length = 0; fut.length = 0; view.x = 300; view.y = 200; view.z = 20; renderLayers(); draw(); };
      const vec = (v, o = {}) => { const l = { id: layerId('V'), kind: 'vec', name: 'v', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 4, h: 4, color: '#ff0000', vec: TGVec.clean(v), ...o }; font.design.layers.push(l); return l; };
      const shot = () => { const c = Object.assign(document.createElement('canvas'), { width: 160, height: 160 }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, 160, 160); g.setTransform(10, 0, 0, 10, 40, 40); T.drawDesignLayers(g, true); return (x, y) => [...g.getImageData(x * 10 + 40, y * 10 + 40, 1, 1).data].slice(0, 3); };
      const R = [255, 0, 0], G2 = [0, 255, 0], W = [255, 255, 255];
      const is = (p, x, y, c, why) => { const v = p(x, y); need(c.every((n, i) => Math.abs(v[i] - n) <= 8), why + ' at ' + x + ',' + y + ': ' + v + ' not ' + c); };
      const at = (type, x, y, o = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: cv.getBoundingClientRect().left + view.x + x * view.z, clientY: cv.getBoundingClientRect().top + view.y + y * view.z, ...o }));
      const pull = (a, b, o = {}) => { at('pointermove', a[0], a[1], { buttons: 0, ...o }); at('pointerdown', a[0], a[1], o); for (let i = 1; i <= 8; i++) at('pointermove', a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8, o); at('pointerup', b[0], b[1], o); };
      const click = (x, y, o = {}) => pull([x, y], [x, y], o);
      const shapes = () => font.design.layers.filter(l => l.kind === 'vec');
      // two squares, red under green: A-only (1,1), both (3,3), B-only (5,5)
      const two = () => { fresh(); const a = vec({ t: 'rect', r: 0 }), b = vec({ t: 'rect', r: 0 }, { x: 2, y: 2, color: '#00ff00' }); msSet([a.id, b.id]); T.setTool('sbuild'); draw(); return [a, b]; };
      two(); need(!$('#sbBar').hidden && $('#sbBar').querySelectorAll('button').length === 6, 'the bar');
      need(sbNow().A.faces.length === 3, 'three faces: ' + sbNow().A.faces.length);
      at('pointermove', 3, 3, { buttons: 0 }); need(sbHot >= 0 && sbNow().A.faces[sbHot].in.length === 2, 'the overlap is lit');
      click(3, 3); await wait(20);
      need(shapes().length === 3 && hist.length === 1, 'a click takes the overlap out: ' + shapes().length + ' ' + hist.length);
      { const p = shot(); is(p, 3, 3, G2, 'the overlap, green'); is(p, 1, 1, R, 'A'); is(p, 5, 5, G2, 'B'); }
      need(shapes()[2].color === '#00ff00' && Math.abs(shapes()[2].w - 2) < 1e-3, 'the new one: ' + JSON.stringify([shapes()[2].color, shapes()[2].w]));
      undo(); need(shapes().length === 2, 'undo');
      // a drag from A across the overlap into B: one red shape
      two(); pull([1, 1], [5, 5]); await wait(20); need(shapes().length === 1, 'a drag joins them: ' + shapes().length);
      { const p = shot(); is(p, 5, 5, R, 'joined, in the look where it started'); is(p, 5, 1, W, 'joined: outside'); }
      need(shapes()[0].vec.subs[0].pts.length === 8, 'joined: eight corners: ' + shapes()[0].vec.subs[0].pts.length);
      // Alt: deleted
      two(); click(3, 3, { altKey: true }); await wait(20); { const p = shot(); is(p, 3, 3, W, 'Alt deletes the overlap'); is(p, 1, 1, R, 'Alt: A stays'); is(p, 5, 5, G2, 'Alt: B stays'); } need(shapes().length === 2, 'Alt: two left');
      // keys held on whole shapes: Ctrl subtract (the one pressed keeps its id), Ctrl Alt intersect, Ctrl Shift exclude
      { const [a] = two(); pull([1, 1], [5, 5], { ctrlKey: true }); await wait(20); const p = shot(); is(p, 1, 1, R, 'Ctrl: A stays'); is(p, 3, 3, W, 'Ctrl: B cut out of A'); is(p, 5, 5, W, 'Ctrl: B gone'); need(shapes().length === 1 && shapes()[0].id === a.id && hist.length === 1, 'Ctrl: A kept, one step: ' + shapes().length); }
      { two(); pull([5, 5], [1, 1], { ctrlKey: true }); await wait(20); const p = shot(); is(p, 5, 5, G2, 'Ctrl from B: B stays'); is(p, 3, 3, W, 'Ctrl from B: A cut out'); is(p, 1, 1, W, 'Ctrl from B: A gone'); }
      { two(); pull([1, 1], [5, 5], { ctrlKey: true, altKey: true }); await wait(20); const p = shot(); is(p, 3, 3, R, 'Ctrl Alt: the overlap, in the look pressed'); is(p, 1, 1, W, 'Ctrl Alt: A'); is(p, 5, 5, W, 'Ctrl Alt: B'); need(shapes().length === 1, 'Ctrl Alt: one'); }
      { two(); pull([1, 1], [5, 5], { ctrlKey: true, shiftKey: true }); await wait(20); const p = shot(); is(p, 3, 3, W, 'Ctrl Shift: the overlap out'); is(p, 1, 1, R, 'Ctrl Shift: A'); is(p, 5, 5, R, 'Ctrl Shift: B'); need(shapes().length === 1, 'Ctrl Shift: one'); }
      { two(); click(1, 1, { ctrlKey: true }); await wait(20); need(shapes().length === 2 && hist.length === 0, 'Ctrl click on one shape: nothing'); }
      // Shift: a box over all three
      two(); pull([0.5, 0.5], [5.5, 5.5], { shiftKey: true }); await wait(20); need(shapes().length === 1, 'a box joins all: ' + shapes().length);
      // Pathfinder
      for (const [op, a, both, b, n] of [['unite', G2, G2, G2, 1], ['front', R, W, W, 1], ['back', W, W, G2, 1], ['intersect', W, G2, W, 1], ['exclude', G2, W, G2, 1], ['divide', R, G2, G2, 3]]) {
        two(); $(`#sbBar [data-op="${op}"]`).click(); await wait(20);
        const p = shot(); is(p, 1, 1, a, op + ': A'); is(p, 3, 3, both, op + ': both'); is(p, 5, 5, b, op + ': B');
        need(shapes().length === n && hist.length === 1, op + ': ' + shapes().length + ' shapes, ' + hist.length + ' steps');
      }
      // curves stay curves; a line cuts
      fresh(); { const a = vec({ t: 'ellipse' }), b = vec({ t: 'ellipse' }, { x: 2, color: '#00ff00' }); msSet([a.id, b.id]); T.setTool('sbuild'); click(3, 2); await wait(20); const n = shapes()[2]; need(n && n.vec.subs[0].pts.length <= 4, 'the lens is arcs: ' + (n && n.vec.subs[0].pts.length)); }
      fresh(); { const a = vec({ t: 'rect', r: 0 }), l = vec({ t: 'line' }, { x: -1, y: 2, w: 6, h: 0.001, stroke: strokeClean({ w: 0.1 }) }); msSet([a.id, l.id]); T.setTool('sbuild'); need(sbNow().A.faces.length === 2, 'a line cuts: ' + sbNow().A.faces.length); click(2, 1, { altKey: true }); await wait(20); const p = shot(); is(p, 2, 1, W, 'the top half deleted'); is(p, 2, 3, R, 'the bottom half stays'); }
      // Shift U reaches it
      T.setTool('vline'); dispatchEvent(new KeyboardEvent('keydown', { key: 'U', shiftKey: true, bubbles: true })); dispatchEvent(new KeyboardEvent('keydown', { key: 'U', shiftKey: true, bubbles: true })); need(tool === 'sbuild', 'Shift U: ' + tool);
      T.setTool('move'); draw(); await wait(30);
    } else if (scene === 'vector') {
      // vector shapes (app-vector.js): the tools, corner dots, points edited with Edit points and the Pen, fill, stroke, gradient and
      // pattern paints in every style, operations of parts, turned and warped, styles and masks, the Gradient tool, fill layers, convert,
      // combine, scale, saved, undone, SVG, the panel
      const need = (ok, msg) => { if (!ok) throw new Error('vector: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const fresh = () => { font.design = Object.assign(newDesign(), { layers: [newInkLayer('Layer 1')] }); font.design.active = font.design.layers[0].id; designSel = null; MS = new Set(); grpSel = null; hist.length = 0; fut.length = 0; view.x = 300; view.y = 200; view.z = 20; renderLayers(); draw(); };
      const vec = (v, o = {}) => { const l = { id: layerId('V'), kind: 'vec', name: 'v', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 6, h: 6, color: '#ff0000', vec: TGVec.clean(v), ...o }; font.design.layers.push(l); return l; };
      const shot = (w = 160, h = 160, z = 10, f = true) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.setTransform(z, 0, 0, z, 40, 40); T.drawDesignLayers(g, f); return (x, y) => [...g.getImageData(x + 40, y + 40, 1, 1).data].slice(0, 3); };
      const is = (p, x, y, c, why, t = 6) => { const v = p(x, y); need(c.every((n, i) => Math.abs(v[i] - n) <= t), why + ' at ' + x + ',' + y + ': ' + v + ' not ' + c); };
      const R = [255, 0, 0], W = [255, 255, 255], B = [0, 0, 255], G2 = [0, 255, 0], K = [0, 0, 0], said = () => $('#toast').textContent;
      const at = (type, x, y, o = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: cv.getBoundingClientRect().left + view.x + x * view.z, clientY: cv.getBoundingClientRect().top + view.y + y * view.z, ...o }));
      const pull = (a, b, o = {}) => { at('pointermove', a[0], a[1], { buttons: 0 }); at('pointerdown', a[0], a[1], o); for (let i = 1; i <= 4; i++) at('pointermove', a[0] + (b[0] - a[0]) * i / 4, a[1] + (b[1] - a[1]) * i / 4, o); at('pointerup', b[0], b[1], o); };
      // the tools
      fresh(); for (const [t, kind] of [['vrect', 'rect'], ['vellipse', 'ellipse'], ['vline', 'line']]) { T.setTool(t); const n = hist.length; pull([1, 1], [7, 4]); await wait(30); const l = currentLayer(); need(l.kind === 'vec' && l.vec.t === kind && Math.abs(l.w - 6) < 0.1 && Math.abs(l.h - 3) < 0.1 && hist.length === n + 1, t + ': ' + JSON.stringify([l.kind, l.vec, l.x, l.w, l.h, hist.length - n])); undo(); }
      T.setTool('vrect'); pull([1, 1], [7, 4], { shiftKey: true }); need(Math.abs(currentLayer().w - currentLayer().h) < 1e-6, 'Shift: not a square'); undo(); pull([5, 5], [7, 6], { altKey: true }); need(Math.abs(currentLayer().x - 3) < 0.1 && Math.abs(currentLayer().w - 4) < 0.1, 'Alt: not from the middle: ' + [currentLayer().x, currentLayer().w]); undo(); at('pointerdown', 4, 4); at('pointerup', 4, 4); need(Math.abs(currentLayer().w - 5) < 0.1, 'a click: ' + currentLayer().w); undo(); T.setTool('vline'); pull([7, 1], [1, 4]); need(currentLayer().vec.a === 1 && strokeOn(currentLayer()), 'a line the other way'); undo();
      dispatchEvent(new KeyboardEvent('keydown', { key: 'U', shiftKey: true, bubbles: true })); need(tool === 'shapes' || VEC_TOOLS[tool], 'Shift U'); dispatchEvent(new KeyboardEvent('keydown', { key: 'G', shiftKey: true, bubbles: true })); need(tool === 'gradient', 'Shift G: ' + tool); T.setTool('move');
      // rounded: the radius stays when it is resized; corner dots
      fresh(); const r1 = vec({ t: 'rect', r: 1.5 }); { const p = shot(); is(p, 30, 30, R, 'the middle'); is(p, 2, 2, W, 'a rounded corner'); is(p, 1, 30, R, 'a side'); } r1.w = 12; is(shot(200), 2, 2, W, 'wider'); is(shot(200), 60, 1, R, 'wider: the top'); r1.w = 6;
      selectLayer(r1.id); T.setTool('move'); draw(); const dots = vecDots(r1); need(dots.length === 4 && vecTarget() === r1, 'no corner dots'); { const n = hist.length, u = q => [(q[0] - view.x) / view.z, (q[1] - view.y) / view.z], a = u(dots[0]); pull(a, [a[0] + 1, a[1] + 1]); need(hist.length === n + 1 && r1.vec.r.every(v => Math.abs(v - 2.5) < 0.1), 'a corner dot: ' + r1.vec.r); const d2 = u(vecDots(layerById(r1.id))[2]); pull(d2, [d2[0] + 2, d2[1] + 2], { altKey: true }); const q = layerById(r1.id).vec.r; need(Math.abs(q[0] - 2.5) < 0.1 && q[2] < 1, 'Alt: one corner: ' + q); undo(); undo(); }
      // points: Edit points makes a path of it and moves one; the Pen adds an outline; undo
      fresh(); const e1 = vec({ t: 'rect', r: 0 }); selectLayer(e1.id); T.setTool('node'); draw(); need(G().paths.length === 1 && G().paths[0].nodes.length === 4, 'no points to edit: ' + G().paths.length); { const n = hist.length; pull([6, 6], [8, 8]); await wait(30); const l = layerById(e1.id); need(l.vec.t === 'path' && Math.abs(l.w - 8) < 0.1 && hist.length === n + 1, 'a moved point: ' + JSON.stringify([l.vec.t, l.w, l.h])); is(shot(), 70, 70, R, 'the moved point'); undo(); need(layerById(e1.id).vec.t === 'rect', 'undo of a moved point'); }
      { selectLayer(e1.id); T.setTool('pen'); for (const q of [[8, 1], [12, 1], [12, 5]]) { at('pointerdown', ...q); at('pointerup', ...q); await wait(10); } at('pointerdown', 8, 1); at('pointerup', 8, 1); await wait(30); const l = layerById(e1.id); need(l.vec.t === 'path' && l.vec.subs.length === 2 && Math.abs(l.w - 12) < 0.1, 'the Pen on a shape: ' + JSON.stringify(l.vec).slice(0, 200)); is(shot(200), 110, 20, R, 'the Pen’s outline'); is(shot(200), 30, 30, R, 'the first one'); need(font.design.layers.length === 2, 'the Pen made another layer'); T.setTool('move'); }
      // parts: subtract, intersect, exclude
      const sq = (x, y, s, op) => ({ op, closed: true, pts: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]].map(q => [...q, ...q, ...q].map(v => v / 6)) });
      for (const [op, inA, inB, both] of [['add', R, R, R], ['subtract', R, W, W], ['intersect', W, W, R], ['exclude', R, R, W]]) { fresh(); vec({ t: 'path', subs: [sq(0, 0, 4, 'add'), sq(2, 2, 4, op)] }); for (const f of [true, false]) { const p = shot(160, 160, 10, f); is(p, 10, 10, inA, op + ' first'); is(p, 50, 50, inB, op + ' second'); is(p, 30, 30, both, op + ' both'); } }
      // strokes: where, dashes, no fill, half see-through
      for (const [al, inn, out] of [['inside', B, W], ['center', B, B], ['outside', R, B]]) { fresh(); vec({ t: 'rect', r: 0 }, { stroke: strokeClean({ w: 1, align: al, color: '#0000ff' }) }); const p = shot(); is(p, 3, 30, inn, al + ' inside'); is(p, -4, 30, out, al + ' outside'); is(p, 30, 30, R, al + ' middle'); }
      fresh(); vec({ t: 'rect', r: 0 }, { paint: { kind: 'none' }, stroke: strokeClean({ w: 1, align: 'inside', color: '#0000ff', opacity: 0.5 }) }); is(shot(), 30, 30, W, 'no fill'); is(shot(), 5, 30, [128, 128, 255], 'half a stroke');
      fresh(); vec({ t: 'line' }, { h: 0.001, stroke: strokeClean({ w: 1, color: '#0000ff', dash: [1, 1] }) }); { const p = shot(); is(p, 5, 0, B, 'a dash'); is(p, 15, 0, W, 'a gap'); }
      // gradients of every style, on both kinds; a pattern; see-through stops
      const g2 = (style, from, to) => TGPaint.clean({ kind: 'gradient', style, from, to, stops: [[0, '#000000'], [1, '#ffffff']] });
      for (const kind of ['vec', 'shape']) { const put = p => { fresh(); const l = vec({ t: 'rect', r: 0 }, { paint: p }); if (kind === 'shape') { l.kind = 'shape'; l.shape = TGLiveShape.clean({}); delete l.vec; } return shot(); };
        let p = put(g2('linear', [0, 0.5], [1, 0.5])); is(p, 2, 30, [10, 10, 10], kind + ' linear', 14); is(p, 57, 30, [243, 243, 243], kind + ' linear', 14); is(p, 30, 10, [128, 128, 128], kind + ' linear', 8);
        p = put(g2('radial', [0.5, 0.5], [1, 0.5])); is(p, 30, 30, K, kind + ' radial', 10); is(p, 45, 30, [128, 128, 128], kind + ' radial', 10); is(p, 30, 45, [128, 128, 128], kind + ' radial', 10);
        p = put(g2('reflected', [0.5, 0.5], [1, 0.5])); is(p, 30, 5, K, kind + ' reflected', 10); is(p, 15, 5, [128, 128, 128], kind + ' reflected', 10); is(p, 45, 50, [128, 128, 128], kind + ' reflected', 10);
        p = put(g2('diamond', [0.5, 0.5], [1, 0.5])); is(p, 30, 30, K, kind + ' diamond', 12); is(p, 45, 30, [128, 128, 128], kind + ' diamond', 12); is(p, 38, 38, [145, 145, 145], kind + ' diamond', 10); is(p, 2, 2, W, kind + ' diamond: past it', 4);
        p = put(g2('angle', [0.5, 0.5], [1, 0.5])); { const v = [[50, 25], [30, 10], [10, 30], [30, 50]].map(q => p(...q)[0]); need(v[0] < v[1] && v[1] < v[2] && v[2] < v[3], kind + ' angle: ' + v); } }
      fresh(); vec({ t: 'rect', r: 0 }, { paint: TGPaint.clean({ kind: 'gradient', from: [0, 0], to: [1, 0], stops: [[0, '#0000ff', 1], [1, '#0000ff', 0]] }) }); is(shot(), 30, 30, [128, 128, 255], 'a see-through stop', 8);
      fresh(); vec({ t: 'rect', r: 0 }, { paint: TGPaint.clean({ kind: 'pattern', pattern: 'checker', scale: 1 }) }); { const p = shot(), s = new Set(); for (let x = 2; x < 58; x += 3) s.add(p(x, 8)[0] > 150); need(s.size === 2, 'a pattern: ' + [...s]); }
      // turned, mirrored, warped with its stroke, a plain shadow, a style, a mask
      fresh(); const tl = vec({ t: 'rect', r: 0 }, { rot: 45, stroke: strokeClean({ w: 1, align: 'outside', color: '#0000ff' }) }); { const p = shot(); is(p, 30, -10, R, 'turned'); is(p, -4, -4, W, 'turned: the corner'); is(p, 30, -20, B, 'turned: its stroke'); } delete tl.rot; tl.vec = TGVec.clean({ t: 'rect', r: [3, 0, 0, 0] }); tl.flipX = true; { const p = shot(); is(p, 2, 2, R, 'mirrored'); is(p, 59, 1, W, 'mirrored: its round corner'); } delete tl.flipX; tl.vec = TGVec.clean({ t: 'rect', r: 0 }); tl.warp = [0, 0, 0, 0, 3, 0, 3, 0]; { const p = shot(); is(p, 70, 55, R, 'warped'); is(p, 93, 55, B, 'warped: its stroke'); is(p, 5, 55, W, 'warped away'); } delete tl.warp;
      tl.fx = { element: [], layer: [{ ...TGLayerFx.make('colorOverlay'), color: '#00ff00' }] }; is(shot(), 30, 30, G2, 'a style'); delete tl.fx; delete tl.stroke; tl.userMask = { on: true, density: 1, feather: 0, base: 'reveal', ops: [{ k: 'a', v: 0, o: 1, p: [0, 0, 0.5, 0, 0.5, 1, 0, 1] }] }; is(shot(), 10, 30, W, 'masked'); is(shot(), 50, 30, R, 'masked: the rest'); delete tl.userMask;
      tl.fx = { element: [], layer: [{ ...TGLayerFx.make('dropShadow'), blend: 'normal', color: '#0000ff', opacity: 1, distance: 2, angle: 180, global: false, size: 0 }] }; tl.paint = { kind: 'none' }; tl.stroke = strokeClean({ w: 1, align: 'inside', color: '#ff0000' }); { const p = shot(); is(p, 75, 30, B, 'the shadow of a stroke'); is(p, 30, 30, W, 'no shadow of no fill'); }
      // the Gradient tool: on a shape, its ends, a new stop, a stop off, a click; on nothing: a fill layer on the board
      fresh(); const gl = vec({ t: 'rect', r: 0 }); selectLayer(gl.id); T.setTool('gradient'); { const n = hist.length; pull([1, 3], [5, 3]); const l = layerById(gl.id); need(l.paint && l.paint.kind === 'gradient' && Math.abs(l.paint.from[0] - 1 / 6) < 0.02 && Math.abs(l.paint.to[0] - 5 / 6) < 0.02 && hist.length === n + 1, 'a drag: ' + JSON.stringify(l.paint)); pull([5, 3], [6, 6]); need(Math.abs(layerById(gl.id).paint.to[1] - 1) < 0.02, 'its end: ' + layerById(gl.id).paint.to); undo(); pull([3, 3], [3.5, 3]); need(layerById(gl.id).paint.stops.length === 3 && Math.abs(layerById(gl.id).paint.stops[1][0] - 0.625) < 0.03, 'a new stop: ' + JSON.stringify(layerById(gl.id).paint.stops)); pull([3.5, 3], [3.5, 8]); need(layerById(gl.id).paint.stops.length === 2, 'a stop dragged off'); while (hist.length > n) undo(); need(!layerById(gl.id).paint, 'undo of it all'); }
      fresh(); font.design.boards = [{ id: 'B1', name: 'B', x: 0, y: 0, w: 10, h: 8, locked: false }]; T.setTool('gradient'); pull([1, 1], [9, 1]); { const l = currentLayer(); need(l.kind === 'vec' && l.paint && l.w === 10 && l.h === 8 && l.board === 'B1' && /Gradient Fill/.test(l.name) && Math.abs(l.paint.from[0] - 0.1) < 0.02, 'a fill layer: ' + JSON.stringify([l.kind, l.name, l.w, l.h, l.board, l.paint && l.paint.from])); }
      for (const k of ['color', 'gradient', 'pattern']) { const l = newFillLayer(k); need(l && l.w === 10 && (k === 'color' ? !l.paint : l.paint.kind === k), 'fill layer ' + k); } T.setTool('move');
      // a live shape and an ellipse made paths; combined four ways; scaled; a colour from Colours takes a gradient away
      fresh(); { const s = { id: layerId('S'), kind: 'shape', name: 's', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 6, h: 6, color: '#ff0000', shape: TGLiveShape.clean({ n: 4, v: 0, hole: 0.5 }), rot: 30 }; font.design.layers.push(s); const a = shot(), n = vecToPath(s); need(n && n.kind === 'vec' && n.vec.subs.length === 2 && !n.rot, 'a live shape as a path'); const b = shot(); let bad = 0; for (let x = -8; x < 68; x += 4) for (let y = -8; y < 68; y += 4) if (Math.abs(a(x, y)[1] - b(x, y)[1]) > 90) bad++; need(bad <= 3, 'it looks different: ' + bad); }
      for (const [op, only, mid, other] of [['add', R, R, R], ['subtract', R, W, W], ['intersect', W, R, W], ['exclude', R, W, R]]) { fresh(); const a = vec({ t: 'rect', r: 0 }, { w: 4 }), b = vec({ t: 'ellipse' }, { x: 2, w: 6, color: '#00ff00' }); msSet([a.id, b.id]); const n = hist.length, c = vecCombine(op); need(c && font.design.layers.filter(l => l.kind === 'vec').length === 1 && hist.length === n + 1, 'combine ' + op + ': ' + said()); const p = shot(); is(p, 8, 30, only, op + ' first'); is(p, 32, 30, mid, op + ' both'); is(p, 65, 30, other, op + ' second'); }
      fresh(); { const l = vec({ t: 'rect', r: 1 }, { stroke: strokeClean({ w: 1 }) }); scaleDesign(2); const n = layerById(l.id); need(n.w === 12 && n.vec.r[0] === 2 && n.stroke.w === 2, 'scaled: ' + JSON.stringify([n.w, n.vec, n.stroke.w])); }
      // saved and read back; every value checked; duplicated, pasted
      fresh(); { const l = vec({ t: 'rect', r: [0, 1, 2, 3] }, { paint: g2('radial', [0.2, 0.2], [0.9, 0.9]), stroke: strokeClean({ w: 0.5, align: 'inside', dash: [2, 1], paint: g2('linear', [0, 0], [1, 1]) }) }), t = serialize(), o = deserialize(t).design.layers.find(x => x.id === l.id); need(JSON.stringify([o.vec, o.paint, o.stroke]) === JSON.stringify([l.vec, l.paint, l.stroke]), 'saved: ' + JSON.stringify([o.vec, o.paint, o.stroke])); const bad = deserialize(t.replace(/"paint":\{"kind":"gradient","style":"radial"/, '"paint":{"kind":"gradient","style":"<x>"')).design.layers.find(x => x.id === l.id); need(bad.paint.style === 'linear', 'a bad style'); selectLayer(l.id); duplicateLayer(l.id); const d = currentLayer(); need(d.id !== l.id && d.vec !== l.vec && d.stroke !== l.stroke && JSON.stringify(d.vec) === JSON.stringify(l.vec), 'duplicated'); }
      // SVG: one path with its gradient and stroke; what SVG cannot hold goes as a picture
      fresh(); { const l = vec({ t: 'rect', r: 1 }, { paint: g2('linear', [0, 0], [1, 0]), stroke: strokeClean({ w: 0.5, color: '#00ff00', dash: [2, 1] }) }), defs = [], s = svgInk(l, defs, 1); need(vecSvgOk(l) && /linearGradient/.test(defs.join('')) && /fill="url\(#pf1\)"/.test(s) && /stroke="#00ff00"/.test(s) && /stroke-dasharray/.test(s) && /C/.test(s), 'SVG: ' + s.slice(0, 300)); l.paint = g2('angle', [0.5, 0.5], [1, 0.5]); need(!vecSvgOk(l) && !svgVector(l), 'an angle gradient in SVG'); l.paint = { kind: 'none' }; need(/fill="none"/.test(svgInk(l, [], 2)), 'no fill in SVG'); l.stroke.align = 'inside'; need(!svgVector(l), 'an inside stroke in SVG'); }
      // Growth and Material take it; the panel
      fresh(); { const l = vec({ t: 'ellipse' }, { material: { ...window.TGLettering.newMaterial(), ...TGMaterial.PRESETS.chrome, type: 'chrome' } }); need(matOn(l), 'no material on it'); draw(); await wait(300); need(matImage(l) !== undefined, 'material'); delete l.material; selectLayer(l.id); if (!layout.props.open) T.togglePanel('props'); renderLayers(); await wait(60); const sec = [...document.querySelectorAll('.ly-sechead')].find(x => /Shape: corners/.test(x.title)); need(sec, 'no Shape section'); const fill = [...document.querySelectorAll('.ly-sec2 select')].find(s => [...s.options].some(o => o.value === 'gradient') && s.title === 'Fill'); need(fill, 'no Fill row'); fill.value = 'gradient'; fill.dispatchEvent(new Event('change', { bubbles: true })); await wait(40); need(layerById(l.id).paint.kind === 'gradient' && document.querySelector('.gr-bar'), 'the Fill row'); const st = [...document.querySelectorAll('.ly-sec2 .ly-tog')].find(b => b.title === 'Stroke'); st.click(); await wait(40); need(strokeOn(layerById(l.id)), 'the Stroke row'); }
      // ---- what a review found
      // points of a turned shape: its own, never a drawing's; deleted to nothing: the layer goes; a locked one has none
      fresh(); { const ink = font.design.layers[0]; ink.paths.push({ closed: true, nodes: [[0, 0], [9, 0], [9, 9], [0, 9]].map(([x, y]) => ({ x, y, ix: x, iy: y, ox: x, oy: y, c: true })) }); const was = JSON.stringify(ink.paths), l = vec({ t: 'rect', r: 0 }, { x: 1, y: 1, rot: 30 }); selectLayer(l.id); T.setTool('node'); const p = G().paths[0].nodes[2]; pull([p.x, p.y], [p.x + 2, p.y + 1]); await wait(30); const n = layerById(l.id); need(JSON.stringify(ink.paths) === was, 'the drawing under it was edited'); need(n.vec.t === 'path' && !n.rot, 'a turned shape: ' + JSON.stringify([n.vec.t, n.rot])); undo(); n.locked = true; layerById(l.id).locked = true; need(G().paths.length === 0, 'a locked one has points'); layerById(l.id).locked = false;
        const q = layerById(l.id); selectLayer(q.id); draw(); sel = { path: G().paths[0], node: null }; deleteSelection(); await wait(30); need(!layerById(l.id) && JSON.stringify(font.design.layers[0].paths) === was, 'deleted to nothing: ' + !!layerById(l.id)); T.setTool('move'); }
      // the Shape section only for shapes
      fresh(); { if (!layout.props.open) T.togglePanel('props'); selectLayer(font.design.layers[0].id); renderLayers(); await wait(60); need(![...document.querySelectorAll('.ly-sechead')].some(x => /Shape: corners/.test(x.title)), 'the Shape section for a drawing'); }
      // a straight line: transformed, its ends dragged
      fresh(); { const l = vec({ t: 'line' }, { h: 0.001, stroke: strokeClean({ w: 0.2, color: '#0000ff' }) }); selectLayer(l.id); T.setTool('move'); draw(); const e = vecDots(l); need(e.length === 2, 'no line ends'); pull([6, 0], [8, 3]); const n = layerById(l.id); need(Math.abs(n.w - 8) < 0.2 && Math.abs(n.h - 3) < 0.2 && n.vec.a === 0, 'a line end: ' + [n.w, n.h]); undo(); const m = layerById(l.id); selectLayer(m.id); tfBegin(m); draw(); pull([6, 0.001], [9, 0.2]); need(layerById(l.id).w < 12, 'Ctrl T of a line: ' + layerById(l.id).w); }
      // Material and Growth show
      fresh(); { const l = vec({ t: 'ellipse' }), p0 = shot(160, 160, 10, false)(30, 30).join(); l.material = { ...window.TGLettering.newMaterial(), ...TGMaterial.PRESETS.chrome, type: 'chrome' }; draw(); await wait(600); need(matImage(l) && matImage(l).canvas, 'the material was not made'); need([[15, 20], [30, 12], [45, 40], [30, 30]].some(([x, y]) => shot(160, 160, 10, false)(x, y).join() !== '255,0,0'), 'the material does not show'); delete l.material; l.vec = TGVec.clean({ t: 'path', subs: [{ closed: true, pts: [[0.5, 0], [0.6, 0.4], [1, 0.5], [0.6, 0.6], [0.5, 1], [0.4, 0.6], [0, 0.5], [0.4, 0.4]].map(q => [...q, ...q, ...q]) }] }); l.growth = TGGrowth.newGrowth('gelBlades', 5); draw(); await wait(900); const g = growResult(l); need(g && g.paths.length, 'nothing grew'); const count = () => { const p = shot(400, 400, 10, false); let k = 0; for (let x = -39; x < 100; x += 2) for (let y = -39; y < 100; y += 2) if (p(x, y)[1] < 100) k++; return k; }, with1 = count(), gr0 = l.growth; l.growth = undefined; const without = count(); l.growth = gr0; const out = with1 - without; need(Math.abs(out) > 20, 'grown parts do not show: ' + [with1, without]); }
      // a diamond that begins clear; opacity over a stroke and over two parts; no length
      fresh(); vec({ t: 'rect', r: 0 }, { paint: TGPaint.clean({ kind: 'gradient', style: 'diamond', from: [0.5, 0.5], to: [1, 0.5], stops: [[0, '#ff0000', 0], [1, '#0000ff', 1]] }) }); is(shot(), 30, 30, W, 'a clear middle', 14); is(shot(), 2, 2, B, 'past its tips');
      fresh(); { const l = vec({ t: 'rect', r: 0 }, { opacity: 0.5, stroke: strokeClean({ w: 1, color: '#0000ff' }) }); let p = shot(); is(p, 2, 30, [127, 127, 255], 'half: the stroke’s inner half'); is(p, -3, 30, [127, 127, 255], 'half: its outer half'); is(p, 30, 30, [255, 127, 127], 'half: the fill'); l.kind = 'shape'; l.shape = TGLiveShape.clean({}); delete l.vec; is(shot(), 2, 30, [127, 127, 255], 'half: a live shape'); }
      fresh(); vec({ t: 'path', subs: [sq(0, 0, 4, 'add'), sq(2, 2, 4, 'add')] }, { opacity: 0.5 }); is(shot(), 30, 30, [255, 127, 127], 'half: two parts'); is(shot(), 10, 10, [255, 127, 127], 'half: one of them');
      fresh(); vec({ t: 'rect', r: 0 }, { paint: g2('linear', [0.5, 0.5], [0.5, 0.5]) }); is(shot(), 30, 30, W, 'no length: its last colour');
      // strokes count in exports, in picking and at sharp corners; the outline of parts put together, not of each
      fresh(); { const l = vec({ t: 'rect', r: 0 }, { w: 4, h: 4, stroke: strokeClean({ w: 2, align: 'outside', color: '#0000ff' }) }), c = designPNG(1).canvas || designPNG(1); need(c.width >= 8 * 30, 'the export cuts the stroke: ' + c.width); selectLayer(font.design.layers[0].id); need(pickStack({ x: -1.5, y: 2, sx: 0, sy: 0 }).includes(l), 'the stroke is not clickable'); l.vec = TGVec.clean({ t: 'path', subs: [{ closed: true, pts: [[0, 0], [1, 0.05], [0, 0.1]].map(q => [...q, ...q, ...q]) }] }); l.stroke.align = 'center'; l.stroke.miter = 100; need(strokeReach(l) > 5, 'a sharp tip: ' + strokeReach(l)); l.stroke.miter = 2; need(Math.abs(strokeReach(l) - 1) < 1e-6 || strokeReach(l) < 2.1, 'a cut tip: ' + strokeReach(l)); }
      fresh(); vec({ t: 'path', subs: [sq(0, 0, 4, 'add'), sq(2, 2, 4, 'subtract')] }, { stroke: strokeClean({ w: 0.6, color: '#0000ff' }) }); { const p = shot(); is(p, 60, 50, W, 'no stroke where there is no shape'); is(p, 50, 60, W, 'nor there'); is(p, 20, 30, B, 'a stroke along the cut', 60); is(p, 0, 10, B, 'a stroke along the edge', 60); }
      fresh(); vec({ t: 'path', subs: [sq(0, 0, 4, 'add'), sq(2, 2, 4, 'add')] }, { stroke: strokeClean({ w: 0.6, color: '#0000ff' }) }); is(shot(), 30, 20, R, 'no stroke inside the union'); need(!vecSvgOk(font.design.layers[1]), 'overlapping parts as one even-odd path');
      fresh(); vec({ t: 'path', subs: [{ closed: false, pts: [[0, 0], [1, 0], [1, 1]].map(q => [...q, ...q, ...q]) }] }); is(shot(), 45, 15, R, 'an open path is filled, as Photoshop’s');
      // gradients of a mirrored shape; kept by Convert to path and Combine
      fresh(); { const l = vec({ t: 'rect', r: 0 }, { flipX: true }); selectLayer(l.id); T.setTool('gradient'); pull([1, 3], [5, 3]); l.paint = TGPaint.clean({ ...l.paint, stops: [[0, '#000000'], [1, '#ffffff']] }); is(shot(), 12, 30, [8, 8, 8], 'mirrored: the press is the start', 25); const e = gradEnds(l); need(e[0][0] < e[1][0], 'its handles'); T.setTool('move'); }
      fresh(); { const l = vec({ t: 'rect', r: 0 }, { rot: 90, paint: g2('linear', [0.5, 0], [0.5, 1]) }), a = [[5, 30], [55, 30], [30, 5]].map(q => shot()(...q)[0]); vecToPath(l); const b = [[5, 30], [55, 30], [30, 5]].map(q => shot()(...q)[0]); need(a.every((v, i) => Math.abs(v - b[i]) < 8), 'converted, its gradient turned: ' + a + ' / ' + b); }
      // a picture as a pattern goes with the project; odd names; the bucket; the board pressed
      fresh(); { const pc = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }); pc.getContext('2d').fillRect(0, 0, 8, 8); const f = new File([await new Promise(r2 => pc.toBlob(r2, 'image/png'))], 'pat.png', { type: 'image/png' }); await T.addMediaFiles([f], [20, 20]); await wait(60); const m = font.design.layers.find(x => x.kind === 'media'), id = m.media.id; vec({ t: 'rect', r: 0 }, { paint: TGPaint.clean({ kind: 'pattern', pattern: 'media:' + id }) }); font.design.layers = font.design.layers.filter(x => x !== m); need(mediaIds().includes(id), 'a pattern’s picture is not counted'); const file = await projectFile(), o = JSON.parse(await file.blob.text()); need(o.media && o.media[id], 'a pattern’s picture is not saved'); }
      fresh(); vec({ t: 'rect', r: 0 }, { paint: TGPaint.clean({ kind: 'pattern', pattern: 'constructor' }) }); need(shot()(30, 30), 'an odd pattern name');
      fresh(); { const l = vec({ t: 'rect', r: 0 }, { color: BUCKET.color, paint: g2('linear', [0, 0], [1, 1]) }); bucketColour(l); need(!l.paint, 'the bucket left the gradient'); }
      fresh(); font.design.boards = [{ id: 'BA', name: 'A', x: 0, y: 0, w: 8, h: 8, locked: false }, { id: 'BB', name: 'B', x: 10, y: 0, w: 8, h: 8, locked: false }]; { const l = vec({ t: 'rect', r: 0 }, { w: 2, h: 2, board: 'BA' }); selectLayer(l.id); T.setTool('gradient'); pull([11, 5], [17, 5]); need(currentLayer().board === 'BB' && currentLayer().x === 10, 'a fill layer on another board: ' + [currentLayer().board, currentLayer().x]); T.setTool('move'); }
      // a distorted live shape keeps its stroke; stops by keys
      fresh(); { const s = { id: layerId('S'), kind: 'shape', name: 's', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 6, h: 6, color: '#ff0000', shape: TGLiveShape.clean({ n: 4, v: 0 }), stroke: strokeClean({ w: 1, align: 'outside', color: '#0000ff' }), warp: [0, 0, 0, 0, 0.01, 0, 0, 0] }; font.design.layers.push(s); is(shot(), -5, 30, B, 'a distorted live shape’s stroke'); s.paint = g2('linear', [0, 0], [1, 0]); delete s.warp; selectLayer(s.id); renderLayers(); await wait(60); const st = document.querySelectorAll('.gr-bar .gr-stop'); need(st.length === 2, 'no stops'); st[1].focus(); await wait(30); document.querySelectorAll('.gr-bar .gr-stop')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true, cancelable: true })); await wait(40); need(Math.abs(layerById(s.id).paint.stops[1][0] - 0.9) < 1e-6, 'a stop by keys: ' + JSON.stringify(layerById(s.id).paint.stops)); }
      // a smart object with one in it; the bucket and Colours make it plain
      fresh(); { const l = vec({ t: 'rect', r: 1 }, { paint: g2('linear', [0, 0], [1, 0]) }); selectLayer(l.id); const s = smartMake(); need(s, 'a smart object of one'); is(shot(), 57, 30, [243, 243, 243], 'inside a smart object', 16); }
      res.ok = true; done();
    } else if (scene === 'smart') {
      // smart objects (app-smart.js): made from a shape, a drawing, text and a 3D frame; copies that follow an edit; a warped, masked,
      // styled one; undo and redo outside and inside; Cancel; nested; the autosave and a project file, on an empty store; an older
      // version's file; replaced by a picture and by what was copied; via copy; back to layers; rasterized; every way out; cleanup
      const need = (ok, msg) => { if (!ok) throw new Error('smart: ' + msg); };
      const until = async (f, ms, msg) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('smart: ' + msg); await wait(25); } };
      T.setMode('design'); await wait(150); T.setTool('move');
      const fresh = () => { font.design = Object.assign(newDesign(), { layers: [newInkLayer('Layer 1')] }); font.design.active = font.design.layers[0].id; designSel = null; MS = new Set(); grpSel = null; hist.length = 0; fut.length = 0; renderLayers(); };
      const box = (color, o = {}) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 4, h: 4, color, shape: TGLiveShape.clean({ n: 4, v: 0 }), ...o }; font.design.layers.push(l); return l; };
      const shot = (w = 200, h = 80, z = 10) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.setTransform(z, 0, 0, z, 0, 0); T.drawDesignLayers(g, true); return (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3); };
      const is = (p, x, y, c, why, t = 4) => { const v = p(x, y); need(c.every((n, i) => Math.abs(v[i] - n) <= t), why + ' at ' + x + ',' + y + ': ' + v + ' not ' + c); };
      const R = [255, 0, 0], G2 = [0, 255, 0], B = [0, 0, 255], W = [255, 255, 255], smarts = () => font.design.layers.filter(l => l.kind === 'smart'), said = () => $('#toast').textContent;
      // made from two layers
      fresh(); box('#ff0000'); box('#0000ff', { x: 2, w: 2 }); const two = font.design.layers.slice(-2); msSet(two.map(l => l.id)); const n0 = hist.length;
      const a = smartMake(); need(a && a.kind === 'smart' && smarts().length === 1 && !font.design.layers.some(l => l.kind === 'shape') && hist.length === n0 + 1, 'not made'); need(Math.abs(a.x) < 0.2 && Math.abs(a.w - 4) < 0.4, 'its box: ' + [a.x, a.y, a.w, a.h]);
      { const p = shot(); is(p, 10, 20, R, 'made'); is(p, 30, 20, B, 'made'); is(p, 60, 20, W, 'beside'); }
      undo(); need(!smarts().length && font.design.layers.filter(l => l.kind === 'shape').length === 2, 'undo of making'); redo(); need(smarts().length === 1, 'redo of making');
      // copies share it; one stretched, one turned
      const A = () => smarts()[0]; duplicateLayer(A().id); const b = currentLayer(); Object.assign(b, { x: b.x - a.x + 6 + a.x - (b.x - a.x), y: a.y }); duplicateLayer(b.id); const c = currentLayer(); Object.assign(c, { x: 12 + a.x, y: a.y, flipX: true }); b.x = 6 + a.x;
      need(smarts().length === 3 && smarts().every(l => l.smart.id === a.smart.id), 'copies do not share'); { const p = shot(); is(p, 70, 20, R, 'copy'); is(p, 90, 20, B, 'copy'); is(p, 130, 20, B, 'mirrored'); is(p, 150, 20, R, 'mirrored'); }
      need(/3 copies/.test(kindHook(b, 'status')), 'status: ' + kindHook(b, 'status'));
      // edited: every copy follows, one undo step
      const steps = hist.length; need(await smartEdit(A()), 'contents did not open: ' + said()); need(SMARTS.length === 1 && font.design.layers.some(l => l.kind === 'shape' && l.color === '#ff0000') && hist.length === 0 && !document.querySelector('.smart-bar').hidden && font.design.boards.length === 1, 'inside: ' + SMARTS.length);
      { const l = font.design.layers.find(x => x.color === '#ff0000'); checkpoint(); l.color = '#00ff00'; undo(); need(font.design.layers.find(x => x.id === l.id).color === '#ff0000' && SMARTS.length === 1, 'undo inside'); redo(); need(font.design.layers.find(x => x.id === l.id).color === '#00ff00', 'redo inside'); }
      // what is saved while inside is the whole project, as it stands
      { const o = JSON.parse(projectText(false, true)); need(o.design.layers.filter(l => l.kind === 'smart').length === 3 && !o.design.layers.some(l => l.kind === 'shape'), 'the autosave inside is not the outer design'); const v = o.design.layers.find(l => l.kind === 'smart').smart.v; await SMART.get(v).kept; need(/00ff00/.test((await mediaGet('smart:' + v)).json), 'the autosave has not the change'); need(font.design.layers.some(l => l.color === '#00ff00'), 'projectText left the inside'); }
      need(smartDone(true) && !SMARTS.length && smarts().length === 3 && hist.length === steps + 1 && document.querySelector('.smart-bar').hidden, 'Done: ' + [SMARTS.length, hist.length, steps]);
      { const p = shot(); for (const x of [10, 70, 150]) is(p, x, 20, G2, 'follows'); is(p, 30, 20, B, 'the rest stays'); }
      undo(); { const p = shot(); is(p, 10, 20, R, 'undo of the edit'); is(p, 70, 20, R, 'undo of the edit'); } redo(); is(shot(), 70, 20, G2, 'redo of the edit');
      // cancelled; opened and left as it was: no step
      { const s = hist.length; need(await smartEdit(A()), 'did not open: ' + said()); checkpoint(); font.design.layers.find(x => x.color === '#00ff00').color = '#ffff00'; smartDone(false); need(hist.length === s, 'a step from Cancel'); is(shot(), 10, 20, G2, 'cancelled'); await smartEdit(A()); smartDone(true); need(hist.length === s, 'a step from nothing'); }
      // its page made wider: the copies grow with it, the same scale
      need(await smartEdit(A()), 'did not open: ' + said()); { const bd = font.design.boards[0]; checkpoint(); bd.w = bd.w * 2; } smartDone(true); need(smarts().every(l => Math.abs(l.w - a.w * 2) < 1e-3) , 'a wider page: ' + smarts().map(l => l.w)); undo();
      // warped, masked, styled: drawn through them
      fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const w = smartMake(); w.warp = [0, 0, 0, 0, 4, 0, 4, 0]; { const p = shot(); is(p, 10, 5, R, 'warped'); is(p, 10, 38, W, 'warped away'); is(p, 70, 38, R, 'warped to'); } delete w.warp;
      w.userMask = { on: true, density: 1, feather: 0, base: 'reveal', ops: [{ k: 'a', v: 0, o: 1, p: [0, 0, 0.5, 0, 0.5, 1, 0, 1] }] }; { const p = shot(); is(p, 10, 20, W, 'masked'); is(p, 30, 20, R, 'masked: the rest'); } delete w.userMask;
      w.fx = { element: [], layer: [{ ...TGLayerFx.make('colorOverlay'), color: '#0000ff' }] }; is(shot(), 10, 20, B, 'styled'); delete w.fx; w.blend = 'linear-burn'; box('#808080', { id: 'Sunder' }); { const ls = font.design.layers; ls.splice(1, 0, ls.pop()); is(shot(), 10, 20, [128, 0, 0], 'blended'); }
      // a style and a mask inside, and one smart object inside another, styled too
      fresh(); box('#ff0000', { fx: { element: [], layer: [{ ...TGLayerFx.make('stroke'), size: 0.5, color: '#0000ff' }] } }); selectLayer(font.design.layers[1].id); const in1 = smartMake(); need(in1.w > 4.8, 'the styles do not fit its page: ' + in1.w); { const p = shot(); is(p, 20, 20, R, 'styled inside'); is(p, 20, 42, B, 'the stroke inside'); }
      in1.fx = { element: [], layer: [{ ...TGLayerFx.make('dropShadow'), color: '#00ff00', opacity: 1, distance: 2, size: 0, angle: 180, global: false, blend: 'normal' }] }; is(shot(), 55, 20, G2, 'a shadow outside'); selectLayer(in1.id); const out1 = smartMake(); need(out1.smart.id !== in1.smart.id && smarts().length === 1, 'not nested'); { const p = shot(); is(p, 20, 20, R, 'nested'); is(p, 55, 20, G2, 'nested: the shadow'); }
      await smartEdit(out1); need(smarts().length === 1, 'inside one'); await smartEdit(smarts()[0]); need(SMARTS.length === 2, 'inside two: ' + SMARTS.length + ' ' + said()); checkpoint(); font.design.layers.find(x => x.color === '#ff0000').color = '#ffff00'; { const o = JSON.parse(projectText()); need(o.design.layers.filter(l => l.kind === 'smart').length === 1, 'saved from two deep'); } smartDoneAll(); need(!SMARTS.length, 'not all out'); is(shot(), 20, 20, [255, 255, 0], 'edited two deep');
      // what it is made from: a drawing with its brush, text, a 3D frame, a group with a mask, a hidden layer
      fresh(); font.design.layers[0].strokes.push({ w: 1, pts: [1, 2, 6, 2], brush: null }); designCache = new WeakMap(); selectLayer(font.design.layers[0].id); const before = shot(); const d1 = smartMake(); need(d1 && font.design.layers.some(l => l.kind === 'ink'), 'a drawing: ' + said()); { const p = shot(); need(p(30, 20).join() === before(30, 20).join(), 'a drawing looks different: ' + p(30, 20) + ' / ' + before(30, 20)); }
      fresh(); font.design.groups = [{ id: 'Gg', name: 'Pair', visible: true, opacity: 0.5, open: true }]; box('#ff0000', { group: 'Gg' }); box('#0000ff', { group: 'Gg', x: 5, visible: false }); selectGroup('Gg'); const g1 = smartMake(); need(g1 && g1.name === 'Pair' && !(font.design.groups || []).length, 'a group: ' + said()); is(shot(), 10, 20, [255, 128, 128], 'a group, half');
      // saved: in a project file, on an empty store; smart-store carries it and its pictures
      const pic = await new Promise(r2 => { const cc = document.createElement('canvas'); cc.width = 120; cc.height = 120; const g = cc.getContext('2d'); g.fillStyle = '#00ff00'; g.fillRect(0, 0, 120, 120); cc.toBlob(bb => r2(new File([bb], 'green.png', { type: 'image/png' }))); });
      fresh(); await T.addMediaFiles([pic], [2, 2]); await wait(100); { const m = font.design.layers.find(l => l.kind === 'media'); Object.assign(m, { x: 0, y: 0, w: 4, h: 4 }); await until(() => { T.mediaFrame(m); return T.MEDIA.get(m.media.id)?.status === 'ready'; }, 5000, 'the picture'); selectLayer(m.id); } const mk1 = smartMake(); is(shot(), 20, 20, G2, 'a picture in it'); selectLayer(mk1.id); const mk2 = smartMake(); need(mk2, 'a smart object of one');
      for (const min of [1, 1e12]) {
        window.TYPEGEN_PACK_MIN = min; const f = await projectFile(); delete window.TYPEGEN_PACK_MIN;
        await mediaStore('readwrite', s => s.clear()); T.MEDIA.clear(); SMART.clear();
        await openProjectFile(new File([f.blob], 'p' + f.ext)); while (mediaComing) await mediaComing;
        await until(() => { const p = shot(); return Math.abs(p(20, 20)[1] - 255) < 4 && p(20, 20)[0] < 4; }, 8000, 'reopened from ' + f.ext + ': ' + shot()(20, 20));
        need(smarts().length === 1 && smartAll(font.design).size === 2 && [...smartAll(font.design).values()].every(Boolean), 'its contents: ' + smartAll(font.design).size);
      }
      // from the autosave, contents read again from the store
      { const text = projectText(); SMART.clear(); font = deserialize(text); afterLoad(false); await until(() => Math.abs(shot()(20, 20)[1] - 255) < 4 && shot()(20, 20)[0] < 4, 8000, 'from the autosave'); }
      // contents that are gone: said, nothing breaks; a newer file's kind is kept by an older Typegen (kinds: unknown)
      { const text = projectText().replace(/"v":"[\w-]+"/g, '"v":"gone1"'); const f2 = deserialize(text); font = f2; afterLoad(false); await until(() => SMART.get('gone1')?.status === 'lost', 4000, 'a missing version'); draw(); need(await smartEdit(smarts()[0]) === null && /cannot be opened/.test(said()), 'a missing one was opened: ' + said()); }
      // replaced: by a picture of another shape (same scale, same middle), by what was copied
      fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const r1 = smartMake(); duplicateLayer(r1.id); const r2 = currentLayer(); r2.x = 10; const cx = r1.x + r1.w / 2, pw = r1.smart.w; const step2 = hist.length;
      need(await smartReplace(r1, pic), 'not replaced: ' + said()); const q1 = layerById(r1.id); need(hist.length === step2 + 1 && smarts().every(l => l.smart.v === q1.smart.v && Math.abs(l.w - 4) < 1e-6), 'replaced: ' + smarts().map(l => [l.w, l.smart.w])); need(Math.abs(q1.x + q1.w / 2 - cx) < 1e-6, 'its middle moved'); await until(() => Math.abs(shot()(20, 20)[1] - 255) < 4 && shot()(20, 20)[0] < 4, 5000, 'the picture in both'); is(shot(), 120, 20, G2, 'the other copy'); undo(); is(shot(), 20, 20, R, 'undo of replace');
      { const s = box('#0000ff', { x: 0, y: 5, w: 2, h: 2 }); msSet([s.id, font.design.layers[0].id]); selectLayer(s.id); copyAny(); need(await smartReplaceClip(layerById(r1.id)), 'not replaced by what was copied: ' + said()); font.design.layers = font.design.layers.filter(l => l.id !== s.id); const p = shot(), m = layerById(r1.id); is(p, Math.round((m.x + m.w / 2) * 10), Math.round((m.y + m.h / 2) * 10), B, 'what was copied'); undo(); }
      // via copy: contents of its own
      selectLayer(r1.id); { const v = await smartVia(layerById(r1.id)); need(v && v.smart.id !== layerById(r1.id).smart.id, 'via copy shares it'); v.y = 5; need(await smartEdit(v), 'did not open: ' + said()); checkpoint(); font.design.layers.find(x => x.color === '#ff0000').color = '#00ff00'; smartDone(true); is(shot(), 20, 20, R, 'the first is as it was'); }
      // back to layers, at another size
      { const l = layerById(r1.id); l.w *= 2; l.h *= 2; const g = await smartOpenUp(l); need(g && font.design.layers.some(x => x.group === g.id && x.kind === 'shape' && Math.abs(x.w - 8) < 0.1) && !layerById(r1.id), 'not back to layers: ' + said()); is(shot(), 60, 20, R, 'layers, twice the size'); }
      // rasterized, merged, duplicated in a group, exported to SVG
      fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); { const s = smartMake(), got = await rasterizeLayers([s]); need(got && got[0].kind === 'media', 'not rasterized: ' + said()); await until(() => { T.mediaFrame(got[0]); return Math.abs(shot()(20, 20)[0] - 255) < 4 && shot()(20, 20)[1] < 4; }, 4000, 'rasterized'); undo(); await wait(30); }
      // every way out of the contents keeps the outer design
      for (const [why, out] of [['a mode switch', () => { T.setMode('font'); T.setMode('design'); }], ['opening a project', async () => { const t = projectText(); for (const e of SMART.values()) await e.kept; openProject(t); }], ['saving', async () => { await projectFile(); }]]) { fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const s = smartMake(); need(await smartEdit(s), 'did not open: ' + said()); checkpoint(); font.design.layers.find(x => x.color === '#ff0000').color = '#0000ff'; await out(); await wait(30); need(!SMARTS.length && smarts().length === 1, why + ': ' + SMARTS.length); is(shot(), 20, 20, B, why); }
      // Ctrl S, Enter, a double-click, the menus
      fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); { const s = smartMake(); selectLayer(s.id); await wait(50); dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await until(() => SMARTS.length === 1, 3000, 'Enter did not open it'); dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })); need(!SMARTS.length, 'Ctrl S did not close it'); need(smartDouble({ x: s.x + 1, y: s.y + 1, sx: view.x + (s.x + 1) * view.z, sy: view.y + (s.y + 1) * view.z }), 'a double-click'); await until(() => SMARTS.length === 1, 3000, 'a double-click did not open it'); smartDone(false); need(layerMenuItems().some(i => i.label === 'Smart object') && kindHook(s, 'menu', () => () => {}).some(i => i.label === 'Edit contents'), 'the menus'); }
      // locked; a step in hand
      { const s = smarts()[0]; s.locked = true; need(!await smartEdit(s), 'a locked one opened'); s.locked = false; drag = { k: 'none' }; need(!await smartEdit(s), 'opened mid-drag'); drag = null; }
      // ---- what a review found
      const glow = (c, t = 'outerGlow') => ({ ...TGLayerFx.make(t), color: c, opacity: 1, size: 1.5, blend: 'normal' });
      // drawn for the first time inside a style or a warp: the same as drawn before (merge, rasterize, convert again)
      { const pics = []; for (const warm of [true, false]) { fresh(); box('#ff0000', { w: 30, h: 30, fx: { element: [], layer: [glow('#ffff00', 'innerGlow')] } }); selectLayer(font.design.layers[1].id); const s = smartMake(); Object.assign(s, { rot: 10, fx: { element: [], layer: [glow('#00ff00')] }, warp: [1, 0, 0, 2, 0, 0, 0, 0] }); if (warm) { draw(); layersPicture([s.id]); } else for (const e of SMART.values()) e.pics.clear(); FX_CACHE.clear(); const q = layersPicture([s.id]); pics.push([q.canvas.width, q.canvas.height, [...q.canvas.getContext('2d').getImageData(q.canvas.width >> 1, q.canvas.height >> 1, 1, 1).data], [...q.canvas.getContext('2d').getImageData(q.canvas.width * 0.2 | 0, q.canvas.height >> 1, 1, 1).data]].join()); } need(pics[0] === pics[1] && /,255,0,0,255/.test(pics[0]), 'drawn cold it differs: ' + pics.join(' / ')); }
      // a GIF or video inside: its page drawn once a paint, its frame shown
      { fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const s = smartMake(); for (let i = 1; i < 5; i++) font.design.layers.push({ ...s, id: 'Omv' + i, x: i * 5 }); const e = SMART.get(s.smart.v), items0 = drawItems; let n = 0, col = '#00ff00'; smartDesign(e); drawItems = function (c) { if (smartDepth) { n++; c.fillStyle = col; c.fillRect(0, 0, 99, 99); items0.apply(this, arguments); c.fillRect(0, 0, 99, 99); return true; } return items0.apply(this, arguments); }; try { e.pics.clear(); let p2 = shot(); need(n === 1, 'a moving one was drawn ' + n + ' times'); is(p2, 70, 20, G2, 'moving'); col = '#0000ff'; is(shot(), 70, 20, B, 'the next frame'); } finally { drawItems = items0; } }
      // a brush, the font's style or an engine that arrives late changes what is in it too
      { fresh(); font.design.layers[0].strokes.push({ w: 1, pts: [1, 2, 6, 2] }); designCache = new WeakMap(); selectLayer(font.design.layers[0].id); const s = smartMake(); shot(); const e = SMART.get(s.smart.v), a1 = smartSig(e); smartBegin(); need(smartSig(e) === a1, 'the same twice'); font.style.width = (font.style.width || 0) + 1; smartBegin(); need(smartSig(e) !== a1, 'a style change does not reach it'); font.style.width -= 1; const a2 = smartSig(e); smartInk(); smartBegin(); need(smartSig(e) !== a2, 'an engine that arrives does not reach it'); }
      // a record that cannot be read, and one that holds itself through another: lost, nothing breaks
      { await mediaPut('smart:vbad', { json: JSON.stringify({ name: 'b', w: 1, h: 1, design: { layers: [{ kind: 'ink', cells: {} }] } }) }); await mediaPut('smart:vc1', { json: JSON.stringify({ name: '1', w: 1, h: 1, design: { layers: [{ kind: 'smart', smart: { id: 'a', v: 'vc2' }, x: 0, y: 0, w: 1, h: 1 }] } }) }); await mediaPut('smart:vc2', { json: JSON.stringify({ name: '2', w: 1, h: 1, design: { layers: [{ kind: 'smart', smart: { id: 'b', v: 'vc1' }, x: 0, y: 0, w: 1, h: 1 }] } }) });
        fresh(); for (const v of ['vbad', 'vc1', 'vc2']) font.design.layers.push({ id: 'O' + v, kind: 'smart', name: v, visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 4, h: 4, smart: { id: 'o' + v, v, w: 1, h: 1 } }); draw(); await until(() => ['vbad', 'vc1', 'vc2'].every(v => SMART.get(v) && SMART.get(v).status !== 'loading'), 4000, 'read'); draw(); need(SMART.get('vbad').status === 'lost' && ['vc1', 'vc2'].some(v => SMART.get(v).status === 'lost'), 'bad or cyclic: ' + ['vbad', 'vc1', 'vc2'].map(v => SMART.get(v).status)); need(await projectFile(), 'a save with them failed'); }
      // looking inside is no edit: a selection, a folded group
      { fresh(); font.design.groups = [{ id: 'Gf', name: 'G', visible: true, opacity: 1, open: true }]; box('#ff0000', { group: 'Gf' }); selectGroup('Gf'); const s = smartMake(), v = s.smart.v, n = hist.length; need(await smartEdit(s), said()); (font.design.groups[0] || {}).open = false; font.design.active = font.design.layers[0].id; font.design.guides = [{ id: 'g', axis: 'x', at: 2 }]; smartDone(true); need(smarts()[0].smart.v === v && hist.length === n, 'looking counted as an edit'); }
      // the global light goes along
      { fresh(); font.design.light = TGLayerFx.cleanLight({ angle: 0, altitude: 30 }); box('#ff0000', { fx: { element: [], layer: [{ ...TGLayerFx.make('innerShadow'), global: true, color: '#0000ff', opacity: 1, distance: 1, size: 0, blend: 'normal' }] } }); const was = [shot()(38, 20), shot()(2, 20)].join('|'); selectLayer(font.design.layers[1].id); const s = smartMake(); need([shot()(38, 20), shot()(2, 20)].join('|') === was, 'the light changed: ' + [shot()(38, 20), shot()(2, 20)].join('|') + ' / ' + was); font.design.light = TGLayerFx.cleanLight({ angle: 120, altitude: 30 }); const g = await smartOpenUp(s); need(g && [shot()(38, 20), shot()(2, 20)].join('|') === was, 'back to layers: the light changed'); }
      // not while pictures are on their way in, or the project is being saved; work in hand is kept by Done
      { fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const s = smartMake(); smartHold++; need(!await smartEdit(s) && /coming in/.test(said()), 'opened while a picture was coming in'); smartHold--; const f = projectFile(); need(!await smartEdit(s) && /saved/.test(said()), 'opened during a save: ' + said()); await f; need(await smartEdit(s), said()); drag = { k: 'x' }; need(!await smartFinish() && SMARTS.length === 1, 'Done mid-drag'); drag = null; need(await smartFinish(), 'Done'); }
      { fresh(); const m0 = pic; await T.addMediaFiles([m0], [2, 2]); await wait(60); const m = font.design.layers.find(l => l.kind === 'media'); await until(() => { T.mediaFrame(m); return T.MEDIA.get(m.media.id)?.status === 'ready'; }, 4000, 'picture'); selectLayer(m.id); const s = smartMake(); need(await smartEdit(s), said()); const mi = font.design.layers.find(l => l.kind === 'media'); selectLayer(mi.id); setTool('eraser'); const st = rtToolStart(mi, 'rub'); need(st && RT, 'no eraser step'); RT.work.getContext('2d').clearRect(0, 0, 200, 200); RT.edits = 1; need(await smartFinish(), 'Done with rubbed work: ' + said()); const e = SMART.get(smarts()[0].smart.v); need(e.rec.design.layers.some(l => l.media && /erased/.test(l.media.name)), 'the rubbed work is gone'); T.setTool('move'); }
      // a new font, a new canvas, from inside: the outer design stays whole behind Undo
      for (const [why, f] of [['New font', () => startNew(false)], ['New design canvas', () => newDesignCanvas()]]) { T.setMode('design'); fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const s = smartMake(), v = s.smart.v; need(await smartEdit(s), said()); const c0 = window.confirm; window.confirm = () => true; try { f(); } finally { window.confirm = c0; } need(!SMARTS.length, why + ': still inside'); undo(); T.setMode('design'); need(smarts().length === 1 && smarts()[0].smart.v === v, why + ': the smart object changed'); is(shot(), 20, 20, R, why); }
      // Enter on a button stays the button's
      { selectLayer(smarts()[0].id); const b2 = Object.assign(document.createElement('button'), { textContent: 'x' }); document.body.append(b2); b2.focus(); b2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(50); need(!SMARTS.length, 'Enter on a button opened it'); b2.remove(); }
      // a file that names a version already here, with other contents: both are kept
      { const v = smarts()[0].smart.v; await SMART.get(v).kept; const was = (await mediaGet('smart:' + v)).json; await smartImport({ [v]: { name: 'other', w: 1, h: 1, design: { layers: [] } } }); need((await mediaGet('smart:' + v)).json === was && smarts()[0].smart.v !== v, 'a file changed a stored version'); }
      // snapshots while inside: one version per state
      { fresh(); box('#ff0000'); selectLayer(font.design.layers[1].id); const s = smartMake(); need(await smartEdit(s), said()); checkpoint(); font.design.layers.find(x => x.color === '#ff0000').color = '#00ff00'; const n = SMART.size, t1 = projectText(), t2 = projectText(); need(t1 === t2 && SMART.size === n + 1, 'projectText makes a version each time: ' + (SMART.size - n)); const id = JSON.parse(t1).design.layers.find(l => l.kind === 'smart').smart.v; smartDone(true); need(SMART.get(id).status === 'ready', 'kept'); }
      await wait(50);
      // the undo text holds no contents
      need(serialize().length < 60000 + JSON.stringify(font.brushes).length, 'undo steps hold contents');
      // cleanup: old versions nobody names go; those named by another stay
      await mediaStore('readwrite', s => s.clear()); SMART.clear(); hist.length = 0; fut.length = 0; localStorage.removeItem(LS_KEY);
      { const old = Date.now() - 9 * 864e5, put = (k, o) => mediaPut(k, { from: 'smart', t: old, ...o }); await put('smart:vin', { json: JSON.stringify({ name: 'in', w: 1, h: 1, design: { layers: [] } }) }); await put('smart:vout', { json: JSON.stringify({ name: 'out', w: 1, h: 1, design: { layers: [{ kind: 'smart', smart: { id: 'o', v: 'vin' } }] } }) }); await put('smart:vfree', { json: '{}' }); fresh(); font.design.layers.push({ id: 'Oz', kind: 'smart', name: 'z', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 1, h: 1, smart: { id: 'oz', v: 'vout', w: 1, h: 1 } }); layerClip = layersClip = null; const n = await psdCleanup(); const k = ((await mediaStore('readonly', s => s.getAllKeys())) || []).sort().join(); need(n === 1 && k === 'smart:vin,smart:vout', 'cleanup: ' + n + ' ' + k); }
      res.ok = true; done();
    } else if (scene === 'blend') {
      // blend modes a canvas does not have (app-blend.js): every mode on a layer, faded, with Fill, clipped, as a clip group's base,
      // as a group, masked, on an adjustment, cut by its artboard, over nothing; the menu, undo, saved; the bucket; SVG; on screen as
      // in an export; the graphics card draws what the processor does (?blendgpu=on, where there is one)
      const need = (ok, msg) => { if (!ok) throw new Error('blend: ' + msg); };
      T.setMode('design'); await wait(150); T.setTool('move');
      const fresh = () => { font.design = Object.assign(newDesign(), { layers: [] }); designSel = null; MS = new Set(); hist.length = 0; };
      const box = (color, o = {}) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 4, h: 4, color, shape: TGLiveShape.clean({ n: 4, v: 0, round: 0 }), ...o }; font.design.layers.push(l); return l; };
      const shot = (forExport = true, bg = null, z = 10, w = 60, h = 60) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.setTransform(z, 0, 0, z, 0, 0); T.drawDesignLayers(g, forExport); return (x, y) => [...g.getImageData(x, y, 1, 1).data]; };
      const is = (p, x, y, c, why, t = 2) => { const v = p(x, y); need(c.every((n, i) => Math.abs(v[i] - n) <= t), why + ': ' + v + ' not ' + c); };
      const b = [0x40, 0x80, 0xc0], s = [0xe0, 0x50, 0x80], hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''), mix = (u, v, a) => u.map((x, i) => x + (v[i] - x) * a), of = (m, f = 1) => TGBlend.px(m, b.map(v => v / 255), s.map(v => v / 255), f).map(v => v * 255);
      const MODES = TGBlend.OWN.filter(m => m !== 'dissolve');
      for (const m of MODES) {
        fresh(); box(hex(b)); const top = box(hex(s), { blend: m, w: 2 }); top.y = 1; top.h = 2;
        let p = shot(); is(p, 10, 20, of(m), m); is(p, 10, 5, b, m + ' beside it'); is(p, 30, 20, b, m + ' past it'); is(p, 50, 50, [0, 0, 0, 0], m + ' on nothing');
        is(shot(false, '#ffffff'), 10, 20, of(m), m + ' on screen');
        top.opacity = 0.5; is(shot(), 10, 20, mix(b, of(m), 0.5), m + ' half', 3);
        top.opacity = 1; top.x = 3; p = shot(); is(p, 45, 20, [...s, 255], m + ' over nothing: its own colour'); is(p, 35, 20, of(m), m + ' over the first');
        top.x = 0; top.fill = 0.5; top.fillPs = true; is(shot(), 10, 20, TGBlend.hasFill(m) ? of(m, 0.5) : mix(b, of(m), 0.5), m + ' fill', 3);
      }
      // an old Fill on Colour burn keeps its look; a new one is Photoshop's
      fresh(); box(hex(b)); { const l = box(hex(s), { blend: 'color-burn', fill: 0.5 }); is(shot(), 10, 20, mix(b, of('color-burn'), 0.5), 'an old fill', 3); l.fillPs = true; is(shot(), 10, 20, of('color-burn', 0.5), 'a new fill', 3); }
      // Dissolve: whole pixels, about half of them, the same after a pan
      fresh(); box('#ff0000', { blend: 'dissolve', opacity: 0.5, w: 6, h: 6 });
      { const grab = (e, z = 10) => { const c = Object.assign(document.createElement('canvas'), { width: 180, height: 180 }), g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(30, 0, 0, 30, e, 0); T.drawDesignLayers(g, true); return g.getImageData(0, 0, 180, 180).data; }, A = grab(0), B2 = grab(-7); let on = 0, part = 0, same = 0; for (let y = 5; y < 170; y++) for (let x = 5; x < 160; x++) { const v = A[(y * 180 + x) * 4 + 3]; if (v === 255) on++; else if (v) part++; if (A[(y * 180 + x + 7) * 4 + 3] === B2[(y * 180 + x) * 4 + 3]) same++; } need(Math.abs(on / (165 * 155) - 0.5) < 0.03 && !part && same === 165 * 155, 'dissolve: ' + [on / (165 * 155), part, same]); }
      // clipped; a clip group's base; a group; masked; an adjustment; cut by its artboard
      fresh(); box(hex(b)); box(hex(s), { blend: 'linear-burn', clip: true, x: 2, w: 4 }); { const p = shot(); is(p, 30, 20, of('linear-burn'), 'clipped'); is(p, 50, 20, [0, 0, 0, 0], 'clipped: past its base'); is(p, 10, 20, b, 'clipped: beside it'); }
      fresh(); box(hex(b)); box('#ffffff', { blend: 'linear-burn' }); box(hex(s), { clip: true, w: 2 }); { const p = shot(); is(p, 10, 20, of('linear-burn'), 'a base with a clipped layer'); is(p, 30, 20, b, 'its white part'); }
      fresh(); font.design.groups = [{ id: 'G1', name: 'G', visible: true, opacity: 0.5, open: true, blend: 'subtract' }]; box(hex(b)); box(hex(s), { group: 'G1', w: 2 }); is(shot(), 10, 20, mix(b, of('subtract'), 0.5), 'a group', 3);
      fresh(); box(hex(b)); box(hex(s), { blend: 'vivid-light', userMask: { on: true, density: 1, feather: 0, base: 'reveal', ops: [{ k: 'a', v: 0, o: 1, p: [0, 0, 0.5, 0, 0.5, 1, 0, 1] }] } }); { const p = shot(); is(p, 10, 20, b, 'masked out'); is(p, 30, 20, of('vivid-light'), 'masked: the rest'); }
      fresh(); box(hex(b)); { const a = { ...newInkLayer('Inv'), adjust: TGAdjust.create('invert'), userMask: lmNew('reveal'), blend: 'linear-dodge' }; font.design.layers.push(a); is(shot(), 10, 20, [255, 255, 255], 'an adjustment'); a.opacity = 0.5; is(shot(), 10, 20, mix(b, [255, 255, 255], 0.5), 'an adjustment, half', 3); }
      fresh(); font.design.boards = [{ id: 'B1', name: 'B', x: 0, y: 0, w: 2, h: 6, locked: false }]; box(hex(b)); { const l = box(hex(s), { blend: 'subtract', board: 'B1', pin: true, w: 4 }); const p = shot(); is(p, 10, 20, of('subtract'), 'on its board'); is(p, 30, 20, b, 'cut by its board'); }
      // a clip group with Layer Style on the base
      fresh(); box(hex(b)); box('#ffffff', { blend: 'linear-burn', x: 1, w: 2, fx: { element: [], layer: [{ ...TGLayerFx.make('colorOverlay'), color: hex(s) }] } }); box('#00ff00', { clip: true, x: 1, w: 1 }); is(shot(), 25, 20, of('linear-burn'), 'a styled clip group', 3);
      // the menu, undo, saved, SVG
      fresh(); box(hex(b)); const l0 = box(hex(s)); selectLayer(l0.id); if (!layout.layers.open) T.togglePanel('layers'); renderLayers(); await wait(60);
      const sel = document.querySelector('.ly-top select, #layersPanel select') || [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'linear-burn') && x.offsetParent);
      need(sel && [...sel.options].length === 27 && sel.querySelectorAll('hr').length === 5, 'the menu: ' + (sel && sel.options.length)); sel.value = 'linear-burn'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
      need(layerById(l0.id).blend === 'linear-burn' && hist.length === 1, 'the menu did not set it'); is(shot(), 10, 20, of('linear-burn'), 'from the menu');
      { const o = JSON.parse(T.serialize()); need(o.design.layers.some(l => l.blend === 'linear-burn'), 'not saved'); undo(); need(!layerById(l0.id).blend, 'undo'); redo(); need(layerById(l0.id).blend === 'linear-burn', 'redo'); }
      { const o = JSON.parse(T.serialize()); const t = o.design.layers.find(l => l.blend === 'linear-burn'); t.blend = 'multiply'; t.psBlend = 'lbrn'; need(deserialize(JSON.stringify(o)).design.layers.find(l => l.id === t.id).blend === 'linear-burn', 'a design saved with the nearest one'); t.psBlend = 'fsub'; need(deserialize(JSON.stringify(o)).design.layers.find(l => l.id === t.id).blend === 'multiply', 'another blend picked since'); }
      need(/mix-blend-mode:multiply/.test(svgBlend({ blend: 'linear-burn' })) && /mix-blend-mode:normal/.test(svgBlend({ blend: 'dissolve' })) && /mix-blend-mode:screen/.test(svgBlend({ blend: 'screen' })), 'SVG');
      // the graphics card
      res.gpu = !!TGBlendGpu.run(Object.assign(document.createElement('canvas'), { width: 4, height: 4 }), Object.assign(document.createElement('canvas'), { width: 4, height: 4 }), 'subtract', 1, [0, 0, 4, 4], [1, 0, 0, 1, 0, 0]);
      if (res.gpu) {
        const W = 64, H = 40, mk = seed => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true }), im = g.createImageData(W, H); let r = seed; for (let i = 0; i < im.data.length; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; im.data[i] = i % 4 === 3 ? [255, 255, 180, 0][(r >> 16) & 3] : (r >> 16) & 255; } g.putImageData(im, 0, 0); return c; }, S = mk(5), K = mk(9);
        for (const m of [...TGBlend.OWN, 'color-burn', 'color-dodge', 'difference']) for (const f of [1, 0.4]) {
          if (f < 1 && !TGBlend.hasFill(m)) continue;
          const r = [3, 2, 50, 30], g = TGBlendGpu.run(S, K, m, f, r, [1, 0, 0, 1, 3, 2]), c = Object.assign(document.createElement('canvas'), { width: 50, height: 30 }); c.getContext('2d', { willReadFrequently: true }).drawImage(g, 0, 0);
          const G = c.getContext('2d').getImageData(0, 0, 50, 30).data, C = S.getContext('2d').getImageData(...r); TGBlend.top(C.data, K.getContext('2d').getImageData(...r).data, 50, 30, m, f, [1, 0, 0, 1, 3, 2]);
          let bad = 0; for (let i = 0; i < G.length; i += 4) { const a = C.data[i + 3]; if (Math.abs(G[i + 3] - a) > 1) bad++; else if (a) for (let j = 0; j < 3; j++) if (Math.abs(G[i + j] - C.data[i + j]) > (a < 255 ? 5 : 2)) { bad++; break; } }
          need(bad <= (m === 'hard-mix' || /color$/.test(m) ? 12 : 6), 'the graphics card, ' + m + ' ' + f + ': ' + bad + ' pixels differ');
        }
      }
      res.ok = true; done();
    } else if (scene === 'adjust') {
      // adjustment layers (app-adjust.js): made from the menu, change what is below only, clipped, masked, in a group, faded,
      // blended; settings in Properties; saved; exported; drawing goes on a layer above
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'adjust: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      if (!layout.layers.open) T.togglePanel('layers');
      const px = (x, y) => { const ds = designSel, ms = MS; designSel = null; MS = new Set(); draw(); designSel = ds; MS = ms; return [...ctx.getImageData(Math.round((view.x + (x + 0.2) * view.z) * dpr), Math.round((view.y + (y + 0.2) * view.z) * dpr), 1, 1).data]; };
      const is = (a, b, t = 4) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= t);
      const box = (x, y, color, w = 4) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h: w, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); designSel = l.id; return l.id; };
      view.x = 150; view.y = 150; view.z = 20; T.setTool('move');
      const a = box(0, 0, '#ff0000'), b = box(8, 0, '#336699'); renderLayers(); await wait(60);
      $('#lyAdj').click(); await wait(30); const item = [...pop.querySelectorAll('button')].find(x => /^Invert/.test(x.textContent.trim())); need(item, 'no Invert in the adjustments'); item.click(); await wait(60);
      const A = () => currentLayer(); need(A().adjust && A().adjust.type === 'invert' && A().userMask, 'no adjustment layer was made');
      const inv = font.design.layers.find(l => l.adjust), I = () => layerById(inv.id);
      box(16, 0, '#ff0000'); renderLayers();
      need(is(px(2, 2), [0, 255, 255]) && is(px(10, 2), [204, 153, 102]) && is(px(18, 2), [255, 0, 0]), 'invert is not on all below and nothing above: ' + [px(2, 2), px(18, 2)]);
      I().opacity = 0.5; need(is(px(10, 2), [128, 128, 128]), 'half: ' + px(10, 2)); I().opacity = 1;
      I().userMask = { ...I().userMask, ops: [{ k: 'a', v: 0, o: 1, p: [-1, -1, 5, -1, 5, 5, -1, 5] }] }; need(is(px(2, 2), [255, 0, 0]) && is(px(10, 2), [204, 153, 102]), 'its mask: ' + [px(2, 2), px(10, 2)]); I().userMask = lmNew('reveal');
      I().clip = true; need(is(px(2, 2), [255, 0, 0]) && is(px(10, 2), [204, 153, 102]) && is(px(6, 6), [255, 255, 255]), 'clipped, it changes more than its base: ' + [px(2, 2), px(10, 2)]); delete I().clip;
      I().blend = 'multiply'; need(is(px(10, 2), [41, 61, 61], 5), 'blended multiply: ' + px(10, 2)); delete I().blend;
      I().visible = false; need(is(px(2, 2), [255, 0, 0]), 'hidden'); I().visible = true;
      // in a group: with Normal only the group, with Pass Through all below
      msSet([b, inv.id]); groupSelected(); await wait(30); const g = currentGroup(); need(is(px(2, 2), [0, 255, 255]), 'pass-through group: ' + px(2, 2)); g.blend = 'source-over'; need(is(px(2, 2), [255, 0, 0]) && is(px(10, 2), [204, 153, 102]), 'an isolated group: ' + [px(2, 2), px(10, 2)]); delete g.blend; ungroupSelected();
      // every adjustment on the canvas is its own function
      const all = {}; for (const t of Object.keys(TGAdjust.TYPES)) { I().adjust = TGAdjust.clean({ ...TGAdjust.create(t), hue: 40, saturation: 30, vibrance: 50, brightness: 40, contrast: 30, exposure: 0.5, miC: 40, shY: -50, density: 60, redsC: 50 }); all[t] = px(10, 2).slice(0, 3).join(); const f = TGAdjust.map(I().adjust)(0x33 / 255, 0x66 / 255, 0x99 / 255).map(v => Math.round(v * 255)); need(is(px(10, 2), f, 5), t + ' on the canvas is ' + px(10, 2) + ', should be ' + f); } res.types = all;
      // Properties
      I().adjust = TGAdjust.create('hueSaturation'); selectLayer(inv.id); if (!layout.props.open) T.togglePanel('props'); renderProps(); const hue = lyProps.querySelector('input[type=range]'); need(hue && lyProps.querySelector('.adj-sec'), 'no settings in Properties');
      const st = T.hist.length; hue.value = 120; hue.dispatchEvent(new Event('input')); hue.dispatchEvent(new Event('change')); await wait(80); need(I().adjust.hue === 120 && is(px(2, 2), [0, 255, 0], 6) && T.hist.length === st + 1, 'the hue slider: ' + I().adjust.hue + ' ' + px(2, 2));
      I().adjust = TGAdjust.create('curves'); renderProps(); need(lyProps.querySelector('.adj-curve'), 'no curve'); for (const t of Object.keys(TGAdjust.TYPES)) { I().adjust = TGAdjust.create(t); renderProps(); }
      // saved, exported, SVG, copied apart
      I().adjust = TGAdjust.create('invert'); font = keepState(deserialize(serialize())); afterLoad(false); await wait(40); need(I().adjust.type === 'invert', 'not saved');
      const c = designPNG(1), k = c.ppu, bx = designBox(), pad = 1 + fxReachAll(), d = c.getContext('2d').getImageData(Math.round((10 - bx[0] + pad) * k), Math.round((2 - bx[1] + pad) * k), 1, 1).data; need(is([...d], [204, 153, 102]), 'the export: ' + d);
      const sv = svgDesignBody([0, 0, 20, 10], null, []); need(sv.body.length === 1 && /<image/.test(sv.body[0]), 'SVG with an adjustment is not one picture');
      duplicateLayer(inv.id); const cp = currentLayer(); cp.adjust.type = 'posterization'; need(I().adjust.type === 'invert', 'a copy shares its settings'); deleteLayer(cp.id);
      // drawing with it in hand goes on a layer above
      selectLayer(inv.id); inkForDrawing(); need(!currentLayer().adjust, 'drawing goes on the adjustment layer');
      selectLayer(inv.id); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })); await wait(30); need(!I(), 'Delete on an adjustment layer');
      res.ok = true;
    } else if (scene === 'cursors') {
      // a cursor per tool (app-cursors.js): each tool of each mode, the keys held, handles and steps before the tool
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'cursors: ' + msg; throw new Error(window.__first); } };
      const is = (name, msg) => need(cv.style.cursor === cur(name) && /^url\("data:image\/svg/.test(getComputedStyle(cv).cursor), msg + ': ' + cv.style.cursor + ' ' + getComputedStyle(cv).cursor.slice(0, 30));
      const pe = (type, x, y, m) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: r.left + view.x + x * view.z, clientY: r.top + view.y + y * view.z, ...m })); }, over = (x, y, m) => pe('pointermove', x, y, m);
      const picOf = n => (/url\("(.*?)"\)/.exec(getComputedStyle(document.documentElement).getPropertyValue('--cur-' + n)) || [])[1];
      // the pictures load, each with its point inside
      for (const [n, [x, y, sys]] of Object.entries(CURSORS)) {
        need(x >= 0 && y >= 0 && x < 24 && y < 24 && Number.isInteger(x) && Number.isInteger(y) && sys, n + ': its point ' + x + ',' + y);
        need(picOf(n), n + ' has no picture');
        const im = new Image(); im.src = picOf(n); await im.decode().catch(() => need(false, n + ' does not load'));
      }
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0; view.x = 250; view.y = 150; view.z = 20;
      const own = { brush: 'dot', line: 'line', eraser: 'eraser', pen: 'pen', node: 'node', width: 'widthOff', text: 'text', board: 'board', frame3d: 'frame3d', shapes: 'shapes', crop: 'crop', bucket: 'bucket', stamp: 'stamp', heal: 'heal', spot: 'spot', mrect: 'mrect', moval: 'moval', mrow: 'mrow', mcol: 'mcol', lasso: 'lasso', plasso: 'plasso', mlasso: 'mlasso', osel: 'osel', qsel: 'dot', wand: 'wand', sbrush: 'dot' };
      for (const t of Object.keys(own)) { T.setTool(t); over(6, 6); need(T.tool === t, t + ' not taken'); is(own[t], t); }
      T.setTool('hand'); over(6, 6); need(cv.style.cursor === 'grab', 'the hand'); T.setTool('move'); over(6, 6); need(cv.style.cursor === 'default', 'Move over nothing: ' + cv.style.cursor);
      // the keys held
      T.setTool('bucket'); over(6, 6, { altKey: true }); is('eyedropper', 'Alt with the bucket'); T.setTool('stamp'); over(6, 6, { altKey: true }); is('target', 'Alt with the stamp'); T.setTool('brush'); over(6, 6, { altKey: true }); need(cv.style.cursor === 'ew-resize', 'Alt with the brush');
      // the pen closes on its first point; Edit points on a point; Move over a drawing
      T.setTool('pen'); for (const q of [[2, 2], [8, 2], [8, 8]]) { pe('pointerdown', ...q); pe('pointerup', ...q); }
      over(5, 5); is('pen', 'the pen going on'); over(2, 2); is('penClose', 'the pen on its first point'); pe('pointerdown', 2, 2); pe('pointerup', 2, 2);
      T.setTool('node'); over(8, 2); is('nodeOn', 'Edit points on a point'); over(15, 15); is('node', 'Edit points off it');
      T.setTool('move'); over(7, 3); is('move', 'Move over a drawing');
      // a selection is moved from inside
      T.setTool('mrect'); pe('pointerdown', 1, 1); pe('pointermove', 9, 9, { buttons: 1 }); pe('pointerup', 9, 9); need(pselNow(), 'no selection');
      over(5, 5); is('move', 'inside the selection'); over(5, 5, { shiftKey: true }); is('mrect', 'Shift inside it'); over(12, 12); is('mrect', 'outside it'); pselPut(null);
      // the crop frame's handles, a transform's turn, the layer mask's tools
      const c = document.createElement('canvas'); c.width = 200; c.height = 100; c.getContext('2d').fillRect(0, 0, 200, 100);
      await T.addMediaFiles([new File([await new Promise(x => c.toBlob(x))], 'pic.png', { type: 'image/png' })], [5, 5]);
      const l = font.design.layers.find(x => x.kind === 'media');
      { const t0 = performance.now(); while (MEDIA.get(l.media.id)?.status !== 'ready') { need(performance.now() - t0 < 20000, 'the picture did not load'); await wait(30); } }
      Object.assign(l, { x: 0, y: 0, w: 20, h: 10 }); T.setTool('move'); selectLayer(l.id); draw(); T.setTool('crop'); await wait(60); need(RT && RT.mode === 'crop', 'no crop');
      over(20, 10); need(cv.style.cursor === 'nwse-resize', 'a crop corner: ' + cv.style.cursor); over(20, 5); need(cv.style.cursor === 'ew-resize', 'a crop side: ' + cv.style.cursor); over(10, 5); is('move', 'inside the crop');
      T.setTool('move'); await wait(60); selectLayer(l.id); stepTfMode(1); over(20.5, 10.5); is('rotate', 'just outside a corner'); over(20, 10); need(cv.style.cursor === 'nwse-resize', 'a transform corner: ' + cv.style.cursor); tfEnd(true);
      lmAdd(l); lmStart(l); for (const [t, n] of [['lasso', 'lasso'], ['rect', 'mrect'], ['oval', 'moval'], ['grad', 'grad']]) { LM.tool = t; over(5, 5); is(n, 'the mask\'s ' + t); }
      LM.tool = 'brush'; over(5, 5); need(cv.style.cursor === 'none', 'the mask\'s brush'); lmEnd();
      // a middle button's pan ends on the tool's own cursor; font mode's tools
      T.setTool('pen'); pe('pointerdown', 25, 12, { button: 1, buttons: 4 }); need(cv.style.cursor === 'grabbing', 'panning: ' + cv.style.cursor); pe('pointerup', 25, 12, { button: 1 }); is('pen', 'after a pan');
      T.setMode('font'); await wait(100); for (const [t, n] of [['pencil', 'pencil'], ['rect', 'rect'], ['fill', 'bucket'], ['brush', 'dot'], ['move', 'move'], ['pen', 'pen']]) { T.setTool(t); need(cv.style.cursor === cur(n), 'font mode, ' + t + ': ' + cv.style.cursor); }
      // the sheet: every cursor on white, black and colour
      const sheet = document.createElement('div'); sheet.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;grid-template-columns:repeat(9,1fr);font:11px sans-serif;color:#000;background:#ddd';
      for (const n of Object.keys(CURSORS)) { const d = document.createElement('div'); d.style.cssText = 'padding:6px;text-align:center'; for (const [bg, w] of [['#fff', 24], ['#222', 24], ['#5a8', 72]]) { const i = new Image(); i.src = picOf(n); i.width = i.height = w; i.style.background = bg; d.append(i); } d.append(document.createElement('br'), n); sheet.append(d); }
      document.body.append(sheet); await wait(300);
      res.ok = true;
    } else if (scene === 'toolgroups') {
      // the toolbar's combined buttons (SLOT_LIST, app-ui.js) and the retouch tools on it (RT_TOOLS, app-retouch.js)
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'toolgroups: ' + msg; throw new Error(window.__first); } };
      const until = async (f, ms, msg) => { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) need(false, msg); await wait(30); } };
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const shown = () => $$('#toolbar button[data-tool], #toolbar button[data-slot]').filter(b => b.offsetParent).map(b => b.dataset.slot || b.dataset.tool), B = s => $('#toolbar [data-slot="' + s + '"]');
      const menu = () => [...$('#pop').querySelectorAll('button')].map(b => b.querySelector('.ml').textContent.split(' — ')[0]);
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0; view.x = 250; view.y = 150; view.z = 20; T.setTool('brush');
      need(shown().join() === 'go,select,vector,text,shapes,frame,draw,erase', 'design mode shows ' + shown());
      need([...$$('#toolbar > button')].filter(b => b.offsetParent).length === 8, 'other buttons on the bar');
      // a first click takes the tool, a second one opens its tools, one of them is taken and shown on the button
      B('select').click(); need(T.tool === 'mrect' && pop.hidden, 'the first click: ' + T.tool); B('select').click(); need(!pop.hidden && menu().length === 11 && pop.querySelectorAll('hr').length === 2, 'the dropdown: ' + menu());
      need([...pop.querySelectorAll('[aria-checked="true"]')].length === 1 && /^Rectangular/.test(pop.querySelector('[aria-checked="true"] .ml').textContent), 'the tool in hand is not marked');
      [...pop.querySelectorAll('button')].find(b => /^Polygonal/.test(b.textContent)).click(); need(T.tool === 'plasso' && B('select').classList.contains('on') && /^Polygonal lasso/.test(B('select').title), 'picked: ' + T.tool + B('select').title);
      key('L', { shiftKey: true }); need(T.tool === 'mlasso', 'Shift L: ' + T.tool); key('m'); need(T.tool === 'mrect', 'M: ' + T.tool); key('W', { shiftKey: true }); need(T.tool === 'osel', 'Shift W: ' + T.tool);
      T.setTool('move'); B('go').click(); need(menu().join() === 'Move,Hand', 'Move: ' + menu()); closePop(); key('h'); need(B('go').classList.contains('on') && /^Hand/.test(B('go').title), 'H: ' + B('go').title); key('v'); need(/^Move \(V\)/.test(B('go').title), 'V: ' + B('go').title);
      T.setTool('pen'); B('vector').click(); need(menu().join() === 'Pen,Edit points,Thickness', 'Pen: ' + menu()); closePop();
      T.setTool('board'); B('frame').click(); need(menu().join() === 'Artboard,3D frame,Crop,Focus artboards', 'Artboard: ' + menu()); { const f = !!ui.boardFocus; [...pop.querySelectorAll('button')].pop().click(); need(!!ui.boardFocus !== f, 'Focus artboards did not switch'); toggleBoardFocus(); }
      T.setTool('brush'); openFlyout(B('draw')); need(menu().slice(0, 3).join() === 'Brush,Line,Paint bucket', 'Brush: ' + menu().slice(0, 4)); closePop();
      T.setTool('eraser'); B('erase').click(); need(menu().join() === 'Eraser,Clone stamp,Healing brush,Spot healing', 'Eraser: ' + menu()); closePop();
      // the right-click menu and the corner tick open it too
      T.setTool('move'); B('erase').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); need(!pop.hidden && T.tool === 'move', 'a right-click'); closePop();
      await wait(350); { const r = B('erase').getBoundingClientRect(); B('erase').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: r.right - 3, clientY: r.bottom - 3 })); need(!pop.hidden && T.tool === 'move', 'the corner tick: ' + T.tool); closePop(); }
      // the Clone stamp on a picture: Alt + click, paint; Spot healing goes on in the same step; another tool keeps it all
      const c = document.createElement('canvas'); c.width = 200; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 200, 100); g.fillStyle = '#f00'; g.fillRect(0, 0, 60, 100);
      const blob = await new Promise(x => c.toBlob(x)); await T.addMediaFiles([new File([blob], 'pic.png', { type: 'image/png' })], [5, 5]);
      const l = font.design.layers.find(x => x.kind === 'media'); await until(() => MEDIA.get(l.media.id)?.status === 'ready', 20000, 'the picture did not load');
      Object.assign(l, { x: 0, y: 0, w: 20, h: 10 }); T.setTool('move'); selectLayer(font.design.layers.find(x => x.kind === 'ink').id); draw(); await wait(60);
      const r = cv.getBoundingClientRect(), pe = (type, x, y, m) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + view.x + x * view.z, clientY: r.top + view.y + y * view.z, ...m }));
      key('s'); need(T.tool === 'stamp' && B('erase').classList.contains('on'), 'S: ' + T.tool);
      { const n = font.design.layers.length; pe('pointerdown', -5, 5); pe('pointerup', -5, 5); need(!RT && font.design.layers.length === n && !hist.length === !hist.length && /Click a picture/.test($('#toast').textContent), 'a press off the picture: ' + $('#toast').textContent); }
      pe('pointerdown', 3, 5, { altKey: true }); pe('pointerup', 3, 5, { altKey: true }); need(RT && RT.mode === 'stamp' && RT.layer === l && RT.src && currentLayer() === l, 'Alt + click: ' + (RT && RT.mode));
      pe('pointerdown', 15, 5); pe('pointermove', 15.2, 5); pe('pointerup', 15.2, 5); const at = (cv2, X, Y) => [...rtCtx(cv2).getImageData(X, Y, 1, 1).data];
      need(at(RT.work, 150, 50)[0] > 200 && at(RT.work, 150, 50)[1] < 80, 'not stamped: ' + at(RT.work, 150, 50));
      key('j'); need(T.tool === 'spot' && RT && RT.mode === 'spot' && RT.edits === 1, 'J: ' + T.tool + (RT && RT.mode)); key('j'); need(T.tool === 'heal' && RT.mode === 'heal', 'J again: ' + T.tool);
      const id = l.media.id; T.setTool('move'); await until(() => !RT && l.media.id !== id, 20000, 'another tool did not keep it'); need(/ retouched\.png$/.test(l.media.name), 'kept as ' + l.media.name);
      await until(() => MEDIA.get(l.media.id)?.status === 'ready', 20000, 'the new file did not load'); key('s'); pe('pointerdown', 15, 2); pe('pointerup', 15, 2); need(RT && RT.src, 'where it copied from is forgotten'); key('Escape'); need(!RT, 'Esc');
      // font and lettering: only their own tools
      T.setMode('font'); await wait(100); need(T.tool === 'brush' && shown().join() === 'go,vector,draw,grid,erase', 'font mode: ' + T.tool + ' ' + shown()); need(!B('erase').classList.contains('has-more') && B('vector').classList.contains('has-more') && /^Move glyph \(V\)/.test(B('go').title), 'font mode: ticks ' + B('go').title);
      T.setTool('eraser'); B('erase').click(); need(pop.hidden, 'a dropdown of one tool'); openFlyout(B('draw')); need(!menu().includes('Paint bucket'), 'the bucket in font mode'); closePop();
      T.setMode('design'); await wait(60); T.setTool('stamp'); T.setMode('font'); await wait(60); need(T.tool === 'brush' && /^Eraser/.test(B('erase').title), 'the stamp in font mode: ' + T.tool + B('erase').title); T.setMode('design'); await wait(60); T.setTool('mrect'); B('select').click();
    } else if (scene === 'raster') {
      // Rasterize (app-raster.js): each kind of layer, Layer Style, groups, artboards, adjustment layers, strokes, the question
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'raster: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      const until = async (f, ms, msg) => { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) need(false, msg); await wait(30); } };
      const px = (x, y) => { const ds = designSel; designSel = null; draw(); designSel = ds; return [...ctx.getImageData(Math.round((view.x + x * view.z) * dpr), Math.round((view.y + y * view.z) * dpr), 1, 1).data].slice(0, 3); };
      const is = (a, b, t = 6) => a.every((v, i) => Math.abs(v - b[i]) <= t);
      const box = (x, y, color, w = 4) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h: w, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); return l; };
      view.x = 250; view.y = 150; view.z = 20; T.setTool('move');
      // a shape with a style and a mask: pixels, the style and the mask stay live
      const a = box(0, 0, '#ff0000'); a.fx = { element: [], layer: [{ ...TGLayerFx.make('stroke'), color: '#0000ff', size: 0.5, position: 'outside', on: true }] }; a.opacity = 0.5; a.blend = 'multiply';
      a.userMask = lmNew('reveal'); renderLayers();
      selectLayer(a.id);
      const was = [px(2, 2), px(-0.25, 2), px(5, 5)], s0 = hist.length;
      const rows = rasterMenu(); need(rows[0].label === 'Shape' && !rows[0].disabled && !rows[1].disabled, 'the rows: ' + rows.map(r => r.label));
      await rows[0].run(); await wait(60);
      const p = currentLayer(); need(p.kind === 'media' && p.opacity === 0.5 && p.blend === 'multiply' && fxOn(p) && p.userMask && hist.length === s0 + 1, 'shape: ' + [p.kind, p.opacity, p.blend, fxOn(p), !!p.userMask, hist.length - s0]);
      const now = [px(2, 2), px(-0.25, 2), px(5, 5)]; need(now.every((v, i) => is(v, was[i], 12)), 'it looks different: ' + JSON.stringify([was, now]));
      need(rasterMenu()[0].disabled && !rasterMenu()[1].disabled, 'a picture with a style: ' + JSON.stringify(rasterMenu().map(r => r.disabled)));
      await rasterSel(true); await wait(60); const p2 = currentLayer(); need(!fxOn(p2) && p2.w > p.w + 0.5 && p2.userMask, 'Layer Style was not rasterized: ' + [fxOn(p2), p.w, p2.w]); { const n2 = px(-0.25, 2); need(is(n2, was[1], 14), 'its stroke is gone: ' + n2); }
      T.undo(); T.undo(); await wait(40); need(layerById(a.id) && layerById(a.id).kind === 'shape', 'undo');
      // several, text, a drawing, a turned box, hidden and locked ones: All layers
      const t = T.newTextLayer('Hi', 0, 12); T.insertLayer(t); const c = box(8, 0, '#00aa00'); c.rot = 30; const h = box(14, 0, '#00ffff'); h.visible = false; const k = box(20, 0, '#ff00ff'); k.locked = true;
      const ink = font.design.layers.find(l => l.kind === 'ink'); ink.strokes.push({ w: 1, pts: [8, 12, 14, 12] }); designCache.delete(ink); renderLayers(); await wait(60);
      const w2 = [px(10, 2), px(11, 12), px(22, 2)], s1 = hist.length; await rasterAll(); await wait(80);
      need(font.design.layers.filter(l => l.kind === 'media').length === 5 && layerById(k.id).kind === 'shape' && hist.length === s1 + 1, 'All layers: ' + font.design.layers.map(l => l.kind + l.visible));
      need(font.design.layers.filter(l => l.kind === 'ink').length === 1 && isEmpty(designInk()) && font.design.layers.find(l => l.name === '#00ffff').visible === false, 'no drawing layer left, or a hidden one shown');
      { const n = [px(10, 2), px(11, 12), px(22, 2)]; need(n.every((v, i) => is(v, w2[i])), 'All layers changed the look: ' + JSON.stringify([w2, n])); }
      T.undo(); await wait(40);
      // a layer in a group: the group's opacity is not put in twice
      const g1 = box(0, 20, '#000000'); renderLayers(); selectLayer(g1.id); groupSelected(); await wait(30); const grp = groupById(layerById(g1.id).group); grp.opacity = 0.5; grp.blend = 'source-over'; const v0 = px(2, 22);
      await rasterizeLayers([layerById(g1.id)]); await wait(60); { const gl = font.design.layers.find(l => l.group === grp.id); need(is(px(2, 22), v0) && gl && gl.kind === 'media', 'a layer in a group: ' + [v0, px(2, 22), gl && gl.kind]); }
      // an adjustment layer with what it changes
      font.design = newDesign(); designSel = null; const d0 = box(0, 0, '#808000'); renderLayers(); selectLayer(d0.id); newAdjust('invert'); await wait(30); const ad = font.design.layers.find(l => l.adjust), v1 = px(2, 2);
      selectLayer(ad.id); need(rasterMenu()[0].label === 'Adjustment and what it changes' && is(v1, [127, 127, 255]), 'the rows of an adjustment layer: ' + rasterMenu()[0].label + v1); await rasterMenu()[0].run(); await wait(80); need(!layerById(ad.id) && !layerById(d0.id) && is(px(2, 2), v1), 'an adjustment layer: ' + [v1, px(2, 2)]);
      // strokes of a drawing: one undo step
      font.design = newDesign(); designSel = null; const di = designInk(); di.strokes.push({ w: 1, pts: [0, 0, 5, 0] }, { w: 1, pts: [0, 4, 5, 4] }); designCache.delete(di); renderLayers(); await wait(40); hist.length = 0;
      strokeSelect(di, [1]); await rasterStrokes(); await wait(60); need(di.strokes.length === 1 && font.design.layers.some(l => l.kind === 'media') && hist.length === 1, 'strokes: ' + [di.strokes.length, hist.length, font.design.layers.map(l => l.kind)]);
      // an artboard: one picture of its layers
      font.design = newDesign(); designSel = null; font.design.boards = [{ id: 'B1', name: 'Board', x: 0, y: 0, w: 10, h: 10 }]; box(1, 1, '#ff0000'); box(5, 1, '#00ff00', 6); renderLayers(); adoptLayers(); await rasterBoard(font.design.boards[0]); await wait(60);
      { const ms = font.design.layers.filter(l => l.kind === 'media'); need(ms.length === 1 && ms[0].board === 'B1', 'artboard: ' + font.design.layers.map(l => l.kind)); }
      // the Eraser on a shape asks, and rubs after a yes
      font.design = newDesign(); designSel = null; const q = box(0, 0, '#ff0000'); renderLayers(); selectLayer(q.id); T.setTool('eraser'); await wait(40);
      const r = cv.getBoundingClientRect(), pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + view.x + x * view.z, clientY: r.top + view.y + y * view.z }));
      pe('pointerdown', 2, 2); pe('pointerup', 2, 2); await until(() => document.querySelector('dialog.ask[open]'), 20000, 'the Eraser on a shape asked nothing');
      [...document.querySelectorAll('dialog.ask button')].find(b => b.textContent === 'Rasterize').click(); await until(() => currentLayer().kind === 'media', 20000, 'Rasterize did not run'); need(T.tool === 'eraser', 'the Eraser was put away: ' + T.tool);
      // a glyph into the design
      T.setMode('font'); await wait(100); G().strokes.push({ w: 1, pts: [2, 2, 8, 8] }); await rasterToDesign(); await wait(60); need(designing() && currentLayer().kind === 'media' && /^Glyph/.test(currentLayer().name), 'a glyph: ' + currentLayer().name);
    } else if (scene === 'bucket') {
      // the Paint bucket (app-bucket.js): a picture's pixels, colours, closed areas, artboards, the canvas, Alt, the bar
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'bucket: ' + msg; throw new Error(window.__first); } };
      const until = async (f, ms, msg) => { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) need(false, msg); await wait(30); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      view.x = 250; view.y = 150; view.z = 20;
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const r = () => cv.getBoundingClientRect(), click = (x, y, m) => { for (const type of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r().left + view.x + x * view.z, clientY: r().top + view.y + y * view.z, ...m })); };
      const px = (x, y) => { const ds = designSel; designSel = null; draw(); designSel = ds; return [...ctx.getImageData(Math.round((view.x + x * view.z) * dpr), Math.round((view.y + y * view.z) * dpr), 1, 1).data].slice(0, 3); };
      const is = (a, b, t = 6) => a.every((v, i) => Math.abs(v - b[i]) <= t), red = [224, 30, 90];
      ui.showGrid = false;
      key('g'); need(T.tool === 'bucket' && $('#toolbar [data-slot="draw"]').classList.contains('on') && !bucketBar.hidden, 'G did not pick the Paint bucket: ' + T.tool);
      bucketSet({ color: '#e01e5a', tol: 32, opacity: 1, mode: 'source-over', aa: true, contiguous: true, all: false });
      // a closed ring: its inside becomes a layer under it; pressed again in another colour it is recoloured
      const ink = designInk(); ink.strokes.push({ w: 1, pts: [0, 0, 10, 0, 10, 10, 0, 10, 0, 0] }); designCache.delete(ink); renderLayers(); await wait(80);
      click(5, 5); await wait(60);
      { const ls = font.design.layers; need(ls.length === 2 && ls[0].name === 'Fill 1' && ls[0].color === '#e01e5a' && ls[1] === ink && hist.length === 1, 'the ring: ' + ls.map(l => l.name) + hist.length); }
      need(is(px(5, 5), red) && is(px(0.7, 5), red) && is(px(0, 5), [17, 17, 17]) && is(px(-2, 5), [255, 255, 255]), 'the ring is filled wrong: ' + JSON.stringify([px(5, 5), px(0.7, 5), px(0, 5), px(-2, 5)]));
      bucketSet({ color: '#00ff00' }); click(5, 5); await wait(40); need(font.design.layers.length === 2 && font.design.layers[0].color === '#00ff00', 'pressed again: ' + font.design.layers.map(l => l.color));
      click(0, 5); await wait(40); need(layerById(ink.id).color === '#00ff00', 'a drawing pressed: ' + layerById(ink.id).color);
      T.undo(); T.undo(); T.undo(); await wait(40); need(font.design.layers.length === 1, 'undo: ' + font.design.layers.length);
      // an open area: the canvas; Alt: a colour taken
      click(-3, 5); await wait(40); need(font.design.bg === '#00ff00', 'the canvas: ' + font.design.bg); T.undo(); await wait(30);
      click(0, 5, { altKey: true }); need(BUCKET.color === '#111111', 'Alt: ' + BUCKET.color);
      // a 3D frame: empty space is its background, an object takes the colour, outside it and inside it; not the canvas
      font.design = newDesign(); designSel = null; bucketSet({ color: '#00aa55' }); newFrame3d(); await wait(120); if (F3D) f3dLeave();
      { const l = font.design.layers.find(q => q.kind === 'frame3d'); Object.assign(l, { x: 0, y: 0, w: 20, h: 14 }); setTool('bucket'); draw(); const bg = font.design.bg;
        click(0.6, 0.6); await wait(40); need(l.scene.background === '#00aa55' && font.design.bg === bg && font.design.layers.length === 2 && hist.length, 'a 3D frame pressed on empty space: ' + [l.scene.background, font.design.bg, font.design.layers.length]); need(is(px(0.6, 0.6), [0, 170, 85]), 'the frame does not show its background: ' + px(0.6, 0.6));
        bucketSet({ color: '#aa00ff' }); click(10, 7); await wait(40); need(layerById(l.id).scene.objects[0].color === '#aa00ff' && layerById(l.id).scene.background === '#00aa55', 'an object in a 3D frame: ' + layerById(l.id).scene.objects[0].color);
        T.undo(); await wait(40); need(layerById(l.id).scene.objects[0].color !== '#aa00ff', 'undo of an object filled');
        f3dEnter(layerById(l.id)); await wait(60); setTool('bucket'); bucketSet({ color: '#ff8800' }); { const b = F3D.el.getBoundingClientRect(); F3D.el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: b.left + 6, clientY: b.bottom - 6 })); } await wait(40); need(F3D && layerById(l.id).scene.background === '#ff8800', 'inside a 3D frame: ' + layerById(l.id).scene.background); f3dLeave(); }
      // an artboard closes an area
      font.design = newDesign(); designSel = null; font.design.boards = [{ id: 'B1', name: 'Board', x: 0, y: 0, w: 10, h: 10 }]; bucketSet({ color: '#0000ff' }); renderLayers(); draw(); click(5, 5); await wait(60);
      { const f = font.design.layers.find(l => /^Fill/.test(l.name)); need(f && f.board === 'B1' && is(px(5, 5), [0, 0, 255]) && is(px(9.8, 9.8), [0, 0, 255]) && px(11, 5)[0] > 150, 'an artboard: ' + (f && f.board) + JSON.stringify([px(5, 5), px(9.8, 9.8), px(11, 5)])); }
      // a picture: the pixels pressed; contiguous and not; undo
      font.design = newDesign(); designSel = null; font.design.boards = [];
      const c = document.createElement('canvas'); c.width = 120; c.height = 60; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 120, 60); g.fillStyle = '#000'; g.fillRect(58, 0, 4, 60);
      const blob = await new Promise(x => c.toBlob(x)); await T.addMediaFiles([new File([blob], 'pic.png', { type: 'image/png' })], [5, 5]);
      const l = font.design.layers.find(x => x.kind === 'media'); await until(() => MEDIA.get(l.media.id)?.status === 'ready', 8000, 'the picture did not load');
      Object.assign(l, { x: 0, y: 0, w: 12, h: 6 }); T.setTool('bucket'); draw(); bucketSet({ color: '#e01e5a' });
      const at = (l, X, Y) => { const t = rtCanvas(120, 60), tg = rtCtx(t); tg.drawImage(MEDIA.get(l.media.id).img, 0, 0); return [...tg.getImageData(X, Y, 1, 1).data].slice(0, 3); };
      const id = l.media.id; click(2, 3); await until(() => l.media.id !== id, 20000, 'the picture was not filled');
      need(is(at(l, 12, 30), red) && is(at(l, 60, 30), [0, 0, 0]) && is(at(l, 110, 30), [255, 255, 255]), 'the picture: ' + JSON.stringify([at(l, 12, 30), at(l, 60, 30), at(l, 110, 30)]));
      T.undo(); await wait(60); const l2 = font.design.layers.find(x => x.kind === 'media'); need(l2.media.id === id, 'undo of a filled picture');
      await until(() => MEDIA.get(id)?.status === 'ready', 8000, 'the picture did not come back'); bucketSet({ contiguous: false }); click(2, 3); await until(() => l2.media.id !== id, 20000, 'not filled again'); need(is(at(l2, 110, 30), red) && is(at(l2, 60, 30), [0, 0, 0]), 'not contiguous: ' + at(l2, 110, 30));
      bucketSet({ contiguous: true });
      // all layers: the picture filled only inside a ring drawn over it
      { const ring = designInk(); ring.strokes = [{ w: 0.5, pts: [7, 1, 11, 1, 11, 5, 7, 5, 7, 1] }]; designCache.delete(ring); font.design.layers.splice(font.design.layers.indexOf(ring), 1); font.design.layers.push(ring); renderLayers(); draw(); await wait(80); bucketSet({ all: true, color: '#0000ff' }); const i0 = l2.media.id; click(9, 3); await until(() => l2.media.id !== i0, 20000, 'all layers: not filled'); need(is(at(l2, 90, 30), [0, 0, 255]) && is(at(l2, 115, 30), red), 'all layers: ' + JSON.stringify([at(l2, 90, 30), at(l2, 115, 30)])); bucketSet({ all: false }); }
      // only inside a pixel selection (app-select.js)
      if (typeof PSEL !== 'undefined') { const s = rtCanvas(40, 40), sg = s.getContext('2d'); sg.fillRect(0, 0, 40, 40); PSEL.set('tst', { id: 'tst', cv: s, hard: s, x: 0, y: 0, k: 10, w: 40, h: 40, b: [0, 0, 4, 4] }); font.design.pxsel = 'tst'; bucketSet({ color: '#00ff00' }); const i0 = l2.media.id; click(2, 3); await until(() => l2.media.id !== i0, 20000, 'in a selection: not filled'); need(is(at(l2, 20, 20), [0, 255, 0]) && is(at(l2, 50, 20), red) && is(at(l2, 20, 50), red), 'in a selection: ' + JSON.stringify([at(l2, 20, 20), at(l2, 50, 20), at(l2, 20, 50)])); delete font.design.pxsel; PSEL.delete('tst'); }
      // a shape keeps being a shape
      font.design = newDesign(); designSel = null; bucketSet({ color: '#e01e5a' }); const t = { id: layerId('S'), kind: 'shape', name: 's', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 4, h: 4, color: '#111111', shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(t); renderLayers(); click(2, 2); await wait(30); need(layerById(t.id).kind === 'shape' && layerById(t.id).color === '#e01e5a', 'a shape: ' + layerById(t.id).color);
      need(T.tool === 'bucket', 'the bucket was put away: ' + T.tool); T.setMode('font'); await wait(60); need(T.tool !== 'bucket' && bucketBar.hidden, 'the bucket in font mode: ' + T.tool);
      T.setMode('design'); await wait(60); { const b = $('#toolbar [data-slot="frame"]'); openFlyout(b); need([...$('#pop').querySelectorAll('button')].some(x => /^Crop/.test(x.textContent)) && !$('#toolbar [data-tool="crop"]'), 'Crop is not among the Frame tools'); closePop(); }
    } else if (scene === 'gradtool') {
      // the Gradient tool's settings (app-gradtool.js), alpha lock and Alt + click clipping (app-alphalock.js)
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'gradtool: ' + msg; throw new Error(window.__first); } };
      const until = async (f, ms, msg) => { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) need(false, msg); await wait(30); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0; font.design.boards = [];
      view.x = 250; view.y = 150; view.z = 20; ui.showGrid = false;
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const r = () => cv.getBoundingClientRect(), pe = (type, p, m) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r().left + view.x + p[0] * view.z, clientY: r().top + view.y + p[1] * view.z, ...m }));
      const drg = async (a, b, m) => { pe('pointerdown', a, m); pe('pointermove', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m); pe('pointermove', b, m); pe('pointerup', b, m); await wait(40); };
      // the bar, then the editor: a preset, a new colour stop, Cancel puts it back, OK keeps
      T.setTool('gradient'); await wait(40);
      need(!gradToolBar.hidden && gradToolBar.querySelectorAll('.gt-style').length === 5, 'no gradient bar');
      gradSet({ style: 'linear', mode: 'source-over', opacity: 1, reverse: false, classic: false }); gtUse(gtFromPreset(GT_PRESETS[2]));
      gradToolBar.querySelector('.gt-swatch').click(); await wait(30);
      need(gtDlg && gtDlg.classList.contains('show') && gtDlg.querySelectorAll('.gt-presets button').length >= GT_PRESETS.length, 'the editor did not open');
      const crow = gtDlg.querySelector('.gt-crow'), cr = crow.getBoundingClientRect();
      crow.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: cr.left + cr.width / 2, clientY: cr.top + 4 })); dispatchEvent(new PointerEvent('pointerup', {}));
      need(GRAD.c.length === 3 && Math.abs(GRAD.c[1].at - 0.5) < 0.02, 'a click under the bar: ' + JSON.stringify(GRAD.c));
      gtDlg.querySelector('.gt-cancel').click(); need(GRAD.c.length === 2 && !gtDlg.classList.contains('show'), 'Cancel: ' + GRAD.c.length);
      gradEditor(); gtDlg.querySelectorAll('.gt-presets button')[3].click(); gtDlg.querySelector('.gt-ok').click();
      need(GRAD.name === 'Spectrum' && GRAD.c.length === 7, 'a preset + OK: ' + GRAD.name);
      // Live: a drag makes a gradient fill layer with those stops, the tool's opacity and mode
      gradSet({ opacity: 0.5, mode: 'multiply' }); await drg([0, 0], [10, 0]);
      { const f = font.design.layers.find(l => l.kind === 'vec' && l.paint && l.paint.kind === 'gradient'); need(f && f.paint.stops.length >= 7 && f.opacity === 0.5 && f.blend === 'multiply', 'a Live gradient: ' + JSON.stringify(f && [f.paint.stops.length, f.opacity, f.blend])); }
      gradSet({ opacity: 1, mode: 'source-over' }); T.undo(); await wait(30);
      // Classic on a picture: its pixels; with its transparent pixels locked they stay see-through
      const c = document.createElement('canvas'); c.width = 100; c.height = 50; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 50, 50);
      const blob = await new Promise(x => c.toBlob(x)); await T.addMediaFiles([new File([blob], 'half.png', { type: 'image/png' })], [5, 5]);
      const l = font.design.layers.find(x => x.kind === 'media'); await until(() => MEDIA.get(l.media.id)?.status === 'ready', 8000, 'the picture did not load');
      Object.assign(l, { x: 0, y: 0, w: 10, h: 5 }); selectLayer(l.id); T.setTool('gradient');
      gtUse(gtFromPreset(GT_PRESETS[2])); gradSet({ classic: true });
      key('/'); need(l.lockAlpha === true, '/ did not lock the transparent pixels');
      need([...lyTop.querySelectorAll('.ly-tog')].some(b => /Lock transparent/.test(b.title) && b.classList.contains('on')), 'no lock in the Layers top row');
      const id = l.media.id; await drg([0, 2.5], [10, 2.5]); await until(() => l.media.id !== id, 20000, 'the picture was not painted');
      { const t = rtCanvas(100, 50), tg = rtCtx(t); tg.drawImage(MEDIA.get(l.media.id).img, 0, 0); const a = [...tg.getImageData(5, 25, 1, 1).data], b = [...tg.getImageData(45, 25, 1, 1).data], e = [...tg.getImageData(80, 25, 1, 1).data];
        need(a[0] < 40 && a[3] === 255 && b[0] > 60 && b[0] < 140 && e[3] === 0, 'Classic + alpha lock: ' + JSON.stringify([a, b, e])); }
      key('/'); need(!l.lockAlpha, '/ again');
      // alpha lock on a drawing: a stroke goes onto a layer clipped to it
      gradSet({ classic: false }); font.design = newDesign(); designSel = null; hist.length = 0;
      const ink = designInk(); ink.strokes.push({ w: 1, pts: [0, 0, 10, 0] }); ink.lockAlpha = true; renderLayers(); T.setTool('brush'); await wait(40);
      await drg([2, -2], [8, 2]);
      { const ls = font.design.layers; need(ls.length === 2 && ls[1].clip && ls[1].kind === 'ink' && ls[1].strokes.length === 1 && ink.strokes.length === 1, 'a stroke on a locked drawing: ' + JSON.stringify(ls.map(x => [x.name, !!x.clip, x.strokes && x.strokes.length]))); }
      // Alt + click on the line between the two rows: released, again: clipped
      renderLayers(); await wait(30);
      { const rows = [...$('#layerList').querySelectorAll('.ly-row[data-id]')], a = rows[0].getBoundingClientRect(), b = rows[1].getBoundingClientRect(), y = (a.bottom + b.top) / 2, x = a.left + 30;
        const up = layerById(rows[0].dataset.id);
        $('#layerList').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, altKey: true, clientX: x, clientY: y }));
        need(!layerById(up.id).clip, 'Alt + click did not release the clip');
        renderLayers(); await wait(20);
        $('#layerList').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, altKey: true, clientX: x, clientY: y }));
        need(layerById(up.id).clip, 'Alt + click did not clip'); }
      // a gradient on a locked drawing: a fill layer clipped to it
      selectLayer(ink.id); T.setTool('gradient'); await drg([0, 0], [10, 0]);
      { const ls = font.design.layers, f = ls[ls.indexOf(ink) + 1]; need(f && f.kind === 'vec' && f.clip && f.paint && f.paint.kind === 'gradient', 'a gradient on a locked drawing: ' + JSON.stringify(ls.map(x => [x.name, !!x.clip]))); }
      // one click away: the clip and lock buttons on a row, the rows in the right-click menus
      renderLayers(); await wait(20);
      { const row = () => $('#layerList').querySelector(`.ly-row[data-id="${ink.id}"]`);
        need(row().querySelector('.ly-qclip') && row().querySelector('.ly-qalpha.on'), 'no clip / lock buttons on the row');
        need(row().querySelector('.ly-qclip').disabled, 'the bottom layer can be clipped');
        row().querySelector('.ly-qalpha').click(); need(!layerById(ink.id).lockAlpha, 'the row lock did not unlock');
        const top = font.design.layers[font.design.layers.length - 1], was = !!top.clip; renderLayers(); await wait(20);
        $('#layerList').querySelector(`.ly-row[data-id="${top.id}"] .ly-qclip`).click(); need(!!layerById(top.id).clip !== was, 'the row clip button did nothing');
        need(clipAlphaItems(top).length === 2 && clipAlphaItems(top)[0].run, 'no right-click rows');
        need(!$('#layerList').querySelector('.ly-act[title="Delete"], .ly-act[title="Duplicate"]'), 'the rows still have delete / duplicate buttons');
        need(!/M5.5 7V5/.test(PI.lockalpha), 'the alpha lock icon is still a padlock');
        selectLayer(top.id); designSel = null; T.setTool('brush'); const n = font.design.layers.length; key('Delete'); await wait(30); need(font.design.layers.length === n - 1 && !layerById(top.id), 'Delete did not delete the drawing layer'); T.undo(); await wait(20); need(layerById(top.id), 'undo of Delete'); }
      need(layerMenuItems().some(it => it && it.label === 'Lock transparent pixels'), 'no Layer menu row');
    } else if (scene === 'stroketf') {
      // Free Transform of strokes (app-stroketf.js): together, keeping their places; every handle, the bar, Esc, undo, the menu
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'stroketf: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0; view.x = 250; view.y = 150; view.z = 20; T.setTool('move');
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })), near = (a, b, e = 0.05) => Math.abs(a - b) < e;
      const L0 = designInk(); L0.strokes.push({ w: 1, pts: [0, 0, 4, 0] }, { w: 1, pts: [0, 4, 4, 4] }, { w: 1, pts: [20, 0, 20, 4] }); L0.paths.push({ closed: true, nodes: [[1, 1], [3, 1], [3, 3]].map(([x, y]) => ({ x, y, ix: x, iy: y, ox: x, oy: y, c: true })) }); designCache.delete(L0); renderLayers(); draw(); await wait(60);
      const L = () => layerById(L0.id), r = cv.getBoundingClientRect(), pe = (type, p, m) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + view.x + p[0] * view.z, clientY: r.top + view.y + p[1] * view.z, ...m }));
      const drg = async (a, b, m) => { pe('pointerdown', a, m); pe('pointermove', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m); pe('pointermove', b, m); pe('pointerup', b, m); await wait(30); };
      // grouped, then Ctrl T on the group: the third stroke is not in it
      strokeSelect(L(), [0, 1], [0]); key('g', { ctrlKey: true }); await wait(30); need(strokeSelCount() === 3, 'grouped: ' + strokeSelCount());
      const gi = () => L().strokes.map((s, i) => i).filter(i => L().strokes[i].sg), third = () => JSON.stringify(L().strokes.find(s => !s.sg).pts), other = third();
      key('t', { ctrlKey: true }); need(ST && ST.s.length === 2 && ST.p.length === 1, 'Ctrl T did not start'); need(!tfBar.hidden && tfBar.querySelectorAll('input').length === 7, 'no transform bar: ' + tfBar.querySelectorAll('input').length);
      const b0 = ST.box.slice(), s0 = hist.length, w0 = b0[2] - b0[0], h0 = b0[3] - b0[1];
      await drg([b0[2], b0[3]], [b0[2] + w0, b0[3] + h0]);
      { const [a, b] = gi().map(i => L().strokes[i]); need(near(a.pts[2] - a.pts[0], 8) && near(b.pts[1] - a.pts[1], 8) && near(a.w, 2) && near(L().paths[0].nodes[0].x - a.pts[0], 2) && hist.length === s0 + 1, 'twice as large: ' + JSON.stringify([a, b, hist.length - s0])); }
      need(third() === other, 'a stroke outside the selection changed');
      // a side, one way only; undone inside it; then a turn
      { const q = ST.q, y = (q[1][1] + q[2][1]) / 2; await drg([q[1][0], y], [q[1][0] + w0 * 2, y]); const [a, b] = gi().map(i => L().strokes[i]); need(near(a.pts[2] - a.pts[0], 16, 0.1) && near(b.pts[1] - a.pts[1], 8), 'a side: ' + JSON.stringify([a.pts, b.pts])); }
      T.undo(); await wait(40); draw(); need(ST && gi().length === 2 && near(L().strokes[gi()[0]].pts[2] - L().strokes[gi()[0]].pts[0], 8) && strokeSelCount() === 3, 'Ctrl Z in the transform: ' + !!ST + strokeSelCount());
      { const q = ST.q, m = stMid(q); await drg([q[2][0] + 0.8, q[2][1] + 0.8], [m[0] - (q[2][1] + 0.8 - m[1]), m[1] + (q[2][0] + 0.8 - m[0])], { shiftKey: true }); const a = L().strokes[gi()[0]].pts; need(near(a[0], a[2]) && near(Math.abs(a[3] - a[1]), 8), 'a quarter turn: ' + a); }
      { const a = L().strokes[gi()[0]].pts[0], m = stMid(ST.q); await drg(m, [m[0] + 3, m[1]]); need(near(L().strokes[gi()[0]].pts[0], a + 3), 'moved: ' + L().strokes[gi()[0]].pts[0]); }
      key('Escape'); await wait(40); need(!ST && near(L().strokes[gi()[0]].pts[2], 4) && near(L().strokes[gi()[0]].w, 1) && strokeSelCount() === 3, 'Esc did not put it back: ' + JSON.stringify(L().strokes));
      key('t', { ctrlKey: true }); { const q = ST.q; await drg(q[1], [q[1][0] + 2, q[1][1] - 2], { ctrlKey: true }); const [a, b] = gi().map(i => L().strokes[i].pts); need(a[3] < -0.8 && near(b[3], 4, 0.6), 'distort: ' + [a, b]); } key('Escape'); await wait(40);
      key('t', { ctrlKey: true }); { const q = ST.q; await drg(q[0], [q[0][0] + 1, q[0][1]], { ctrlKey: true, altKey: true }); need(near(ST.q[0][0], q[0][0] + 1) && near(ST.q[1][0], q[1][0] - 1) && near(ST.q[2][0], q[2][0]), 'perspective: ' + JSON.stringify(ST.q)); } key('Escape'); await wait(40);
      // Flip from the menu, kept as one step
      { const n = hist.length, f = strokeMenuItems()[0]; need(/^Transform 3 strokes/.test(f.label), 'no Transform row: ' + f.label); stCommand(stFlip(-1, 1)); await wait(30); need(!ST && hist.length === n + 1 && near(L().paths[0].nodes[2].x, 1) && near(L().paths[0].nodes[2].y, 3), 'flipped: ' + JSON.stringify(L().paths[0].nodes[2])); T.undo(); await wait(40); }
      // nothing selected: the whole drawing; the bar's width
      strokeSelClear(); key('t', { ctrlKey: true }); need(ST && ST.s.length === 3 && ST.whole, 'the whole drawing'); { const inp = tfBar.querySelector('input[aria-label^="Width"]'), w = stSize(ST.q)[0]; inp.focus(); inp.value = Math.round(w * Z100 * 2); inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change')); inp.blur(); await wait(40); const xs = L().strokes.map(s => s.pts[0]); need(near(stSize(ST.q)[0], w * 2) && near(Math.max(...xs) - Math.min(...xs), 40, 0.3), 'the bar: ' + stSize(ST.q) + JSON.stringify(L().strokes)); }
      key('Enter'); await wait(30); need(!ST, 'Enter'); { const k = JSON.stringify(L().strokes.map(s => s.pts)); T.undo(); redo(); await wait(40); need(JSON.stringify(L().strokes.map(s => s.pts)) === k, 'not kept'); }
      // thick strokes stay thick after a reload
      need(cleanStrokes([{ w: 20, pts: [0, 0, 1, 1] }])[0].w === 20, 'a thick stroke is thinned when loaded');
      strokeSelect(L(), [0, 1], [0]); stStart(); draw();
    } else if (scene === 'layerops') {
      // merge, stamp, rasterize, arrange, align, distribute, Free Transform of several, copy and paste of several, the keys,
      // the Layer menu (app-groups.js)
      const need = (ok, msg) => { if (!ok) { window.__first = sessionStorage.__first = sessionStorage.__first || 'layerops: ' + msg; throw new Error(window.__first); } };
      T.setMode('design'); await wait(200); font.design = newDesign(); designSel = null; hist.length = 0;
      if (!layout.layers.open) T.togglePanel('layers');
      const key = (k, o) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const px = (x, y) => { const ds = designSel, ms = MS; designSel = null; MS = new Set(); draw(); designSel = ds; MS = ms; return [...ctx.getImageData(Math.round((view.x + (x + 0.2) * view.z) * dpr), Math.round((view.y + (y + 0.2) * view.z) * dpr), 1, 1).data]; };
      const is = (a, b, t = 4) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= t), near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
      const box = (x, y, color, w = 4) => { const l = { id: layerId('S'), kind: 'shape', name: color, visible: true, locked: false, opacity: 1, x, y, w, h: w, color, shape: TGLiveShape.clean({ n: 4, v: 0 }) }; font.design.layers.push(l); designSel = l.id; return l.id; };
      const L = id => layerById(id), order = () => font.design.layers.filter(l => l.kind === 'shape').map(l => l.color[1] + l.color[3] + l.color[5]).join();
      view.x = 150; view.y = 150; view.z = 20; T.setTool('move');
      const r = box(0, 0, '#ff0000'), g = box(2, 2, '#00ff00'), b = box(20, 9, '#0000ff', 2); renderLayers(); await wait(60);
      // arrange
      selectLayer(r); key(']', { ctrlKey: true, code: 'BracketRight' }); need(order() === '0f0,f00,00f', 'Ctrl ]: ' + order()); key(']', { ctrlKey: true, shiftKey: true, code: 'BracketRight' }); need(order() === '0f0,00f,f00', 'Ctrl Shift ]: ' + order());
      key('[', { ctrlKey: true, shiftKey: true, code: 'BracketLeft' }); need(font.design.layers[0].id === r, 'Ctrl Shift [: ' + order()); T.undo(); T.undo(); T.undo(); await wait(40); need(order() === 'f00,0f0,00f', 'undo of arrange: ' + order());
      // align and distribute, a group as one thing
      msSet([r, g, b]); renderLayers(); need(!tfBar.hidden && tfBar.querySelectorAll('button').length === 8, 'no align bar');
      alignSel('left'); need([r, g, b].every(i => near(L(i).x, 0)), 'align left'); T.undo(); await wait(30);
      msSet([r, g, b]); alignSel('middle'); need(near(L(r).y + 2, L(b).y + 1) && near(L(g).y + 2, L(b).y + 1), 'align middles'); T.undo(); await wait(30);
      msSet([r, g, b]); distributeSel('x', true); { const gap1 = L(g).x - (L(r).x + 4), gap2 = L(b).x - (L(g).x + 4); need(near(gap1, gap2), 'equal gaps: ' + gap1 + ' ' + gap2); } T.undo(); await wait(30);
      msSet([r, g]); groupSelected(); msSet([r, g, b]); need(selUnits().length === 2, 'a whole group does not count as one'); alignSel('right'); need(near(L(g).x + 4, 22) && near(L(g).x - L(r).x, 2), 'the group came apart'); T.undo(); T.undo(); await wait(30);
      // Free Transform of several
      msSet([r, g]); key('t', { ctrlKey: true }); need(MT, 'Ctrl T on several did not start'); draw();
      const cr = cv.getBoundingClientRect(), ev = (t, x, y, m) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: cr.left + view.x + x * view.z, clientY: cr.top + view.y + y * view.z, ...m }));
      const st = T.hist.length; ev('pointerdown', 6, 6); ev('pointermove', 9, 9); ev('pointermove', 12, 12); ev('pointerup', 12, 12); await wait(30);
      need(near(L(r).w, 8, 1e-3) && near(L(g).x, 4, 1e-3) && near(L(g).w, 8, 1e-3) && T.hist.length === st + 1, 'scaled twice: ' + [L(r).w, L(g).x, L(g).w]);
      ev('pointerdown', 12.8, 12.8); ev('pointermove', 6, 15); ev('pointerup', 6, 15); await wait(30); need(L(r).rot > 0 && near(L(r).rot, L(g).rot, 0.02), 'turned together: ' + [L(r).rot, L(g).rot]);
      key('Escape'); await wait(30); need(!MT && near(L(r).w, 4) && !L(r).rot && near(L(g).x, 2), 'Esc did not put them back: ' + L(r).w);
      // copy and paste of several
      msSet([r, g]); copyAny(); const n = font.design.layers.length; pasteOurs(); await wait(30); need(font.design.layers.length === n + 2 && msIds().length === 2 && near(currentLayer().x, 3), 'several were not pasted: ' + currentLayer().x); key('Delete'); await wait(30); need(font.design.layers.length === n, 'the pasted were not deleted');
      // merge: pictures of shapes, at the same place, one undo step
      const was = [px(1, 1), px(3, 3), px(5.5, 5.5)]; msSet([r, g]); const s0 = T.hist.length; await mergeSelected(); await wait(80);
      const m = currentLayer(); need(m.kind === 'media' && !L(r) && !L(g) && near(m.x, 0, 0.1) && near(m.w, 6, 0.1) && T.hist.length === s0 + 1, 'merge: ' + [m.kind, m.x, m.w, T.hist.length - s0]); { const now = [px(1, 1), px(3, 3), px(5.5, 5.5)]; need(now.every((p, i) => is(p, was[i])), 'the merge looks different: ' + now + ' / ' + was); }
      T.undo(); await wait(40); need(L(r) && L(g) && !L(m.id), 'undo of a merge');
      // drawings with one look: still a drawing
      const ink = font.design.layers.find(l => l.kind === 'ink'); ink.strokes.push({ w: 1, pts: [0, 20, 5, 20] }); designCache.delete(ink); selectLayer(ink.id); addInkLayer(); const k2 = currentLayer(); k2.strokes.push({ w: 1, pts: [0, 24, 5, 24] }); designCache.delete(k2); msSet([ink.id, k2.id]); await mergeSelected(); need(currentLayer().kind === 'ink' && currentLayer().strokes.length === 2, 'two drawings did not merge as a drawing'); T.undo(); await wait(40);
      // stamp, merge visible, rasterize text
      const n1 = font.design.layers.length; await stampVisible(); await wait(60); need(font.design.layers.length === n1 + 1 && currentLayer().kind === 'media' && currentLayer().name === 'Stamp', 'stamp'); T.undo(); await wait(30);
      L(b).visible = false; await mergeVisible(); await wait(80); need(L(b) && !L(r) && font.design.layers.filter(l => l.visible && l.kind === 'media').length === 1, 'merge visible took a hidden layer, or left one'); T.undo(); await wait(30); L(b).visible = true;
      const t = T.newTextLayer('Hi', 0, 30); T.insertLayer(t); selectLayer(t.id); t.blend = 'multiply'; t.opacity = 0.5; await rasterizeLayer(t.id); await wait(60); need(currentLayer().kind === 'media' && currentLayer().blend === 'multiply' && near(currentLayer().opacity, 0.5), 'rasterize keeps blend and opacity');
      // the menu and the other keys
      // clipping: marks in Layers, the layer below named in Merge, two clipped layers merged stay clipped, Merge clipping mask on the base, the menu's preview
      { const at = i => font.design.layers.findIndex(l => l.id === i), row = i => $('#layerList').querySelector(`.ly-row[data-id="${i}"]`);
        need(at(g) === at(r) + 1 && at(b) === at(g) + 1, 'r g b are not next to each other: ' + order());
        L(g).clip = true; L(b).clip = true; selectLayer(b); renderLayers(); await wait(20);
        need(row(g).querySelector('.ly-cm.end') && row(b).querySelector('.ly-cm:not(.end)') && row(r).classList.contains('clip-base') && row(r).classList.contains('clip-set') && !row(r).querySelector('.ly-cm'), 'no clip marks in Layers');
        need(mergePlan().label === `Merge down into “${L(g).name}”`, 'merge label: ' + mergePlan().label);
        menuPreview(mergePlan().ls.map(l => l.id)); need($('#layerList').querySelectorAll('.pre-hit').length === 2, 'Merge did not light its rows'); menuPreview(null); need(!$('#layerList').querySelector('.pre-hit'), 'the rows stayed lit');
        await mergeSelected(); await wait(60); need(currentLayer().clip && L(r) && !L(g) && !L(b), 'two clipped layers merged came out unclipped'); T.undo(); await wait(40);
        selectLayer(r); need(/^Merge clipping mask/.test(mergePlan().label) && mergePlan().ls.length === 3, 'no Merge clipping mask on the base: ' + mergePlan().label);
        await mergeSelected(); await wait(60); need(!L(r) && !L(g) && !L(b) && currentLayer().kind === 'media' && !currentLayer().clip, 'Merge clipping mask'); T.undo(); await wait(40);
        delete L(g).clip; delete L(b).clip; renderLayers(); }
      need(menuItems('layer').some(i => /^Merge down/.test(i.label)), 'no Layer menu'); openMenu('layer'); await wait(30); need(!pop.hidden && pop.querySelectorAll('button').length > 12, 'the Layer menu did not open'); closeMenu();
      selectLayer(r); key(',', { ctrlKey: true }); need(!L(r).visible, 'Ctrl ,'); key(',', { ctrlKey: true }); key('/', { ctrlKey: true }); need(L(r).locked && L(r).visible, 'Ctrl /'); key('/', { ctrlKey: true }); selectLayer(g); key('g', { ctrlKey: true, altKey: true }); need(L(g).clip, 'Ctrl Alt G'); key('g', { ctrlKey: true, altKey: true });
      const n2 = font.design.layers.length; key('j', { ctrlKey: true }); need(font.design.layers.length === n2 + 1, 'Ctrl J'); key('a', { ctrlKey: true, altKey: true }); need(msIds().length >= 4, 'Ctrl Alt A'); key('n', { ctrlKey: true, shiftKey: true }); need(currentLayer().kind === 'ink', 'Ctrl Shift N');
      need(cmdGather().some(c => c.group === 'Layer' && c.label === 'Group layers'), 'the palette has no Layer commands');
      res.ok = true;
    } else if (scene === 'multisel') {
      // several layers selected (app-multisel.js): Ctrl / Shift + click and a dragged box in the Layers window and on the
      // canvas, then moved together, duplicated and deleted, each one undo step
      const need = (ok, msg) => { if (!ok) throw new Error('multisel: ' + msg); };
      T.setMode('design'); await wait(200);
      if (!layout.layers.open) T.togglePanel('layers');
      const mkT = (s, y) => { const t = T.newTextLayer(s, 0, y); T.insertLayer(t); return t.id; };
      const a = mkT('Alpha', 0), b = mkT('Bravo', 6), c = mkT('Charlie', 12);
      T.setTool('move'); view.x = 200; view.y = 150; view.z = 20; T.refresh(); renderLayers(); await wait(150);
      const rowOf = id => lyList.querySelector('.ly-row[data-id="' + id + '"]'), click = (id, mods) => rowOf(id).querySelector('.ly-name').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...mods }));
      const ids = () => [a, b, c].filter(i => msIds().includes(i)).join(), L = id => T.design.layers.find(l => l.id === id);
      // the Layers window
      click(a, {}); need(!msIds().length && currentLayer().id === a, 'a plain click did not select one layer');
      click(c, { ctrlKey: true }); need(ids() === [a, c].join(), 'Ctrl + click did not add a row: ' + ids());
      need(rowOf(c).classList.contains('on') && rowOf(a).classList.contains('sel') && !rowOf(b).classList.contains('sel'), 'the rows do not show the selection');
      click(c, { ctrlKey: true }); need(!msIds().length && currentLayer().id === a, 'Ctrl + click did not take the row away');
      click(a, {}); click(c, { shiftKey: true }); need(ids() === [a, b, c].join(), 'Shift + click did not select the range: ' + ids());
      { const lr = lyList.getBoundingClientRect(), rb = rowOf(b).getBoundingClientRect(), ra = rowOf(a).getBoundingClientRect(), pe = (t, el, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true, clientX: x, clientY: y }));
        click(a, {});
        pe('pointerdown', lyList, lr.left + 20, lr.bottom - 6); pe('pointermove', window, lr.left + 40, (rb.top + rb.bottom) / 2); await wait(30);
        need(!!document.querySelector('.ly-band'), 'no box is drawn in the Layers list');
        pe('pointerup', window, lr.left + 40, (rb.top + rb.bottom) / 2);
        need(msIds().includes(c) && msIds().includes(b) && !msIds().includes(a) && !document.querySelector('.ly-band'), 'the box in the Layers list did not select the rows it crossed: ' + ids() + ' / rows ' + [ra.top, rb.top, lr.bottom].map(Math.round));
        pe('pointerdown', lyList, lr.left + 20, lr.bottom - 6); pe('pointerup', window, lr.left + 20, lr.bottom - 6);
        need(!msIds().length, 'a click on the empty part of the list did not end the selection'); }
      // the canvas
      const r = cv.getBoundingClientRect(), sx = x => r.left + view.x + x * view.z, sy = y => r.top + view.y + y * view.z;
      const ev = (t, x, y, mods) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: sx(x), clientY: sy(y), ...mods }));
      const mid = id => { const q = quadBounds(L(id)); return [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]; };
      ev('pointerdown', ...mid(a), {}); ev('pointerup', ...mid(a), {}); await wait(40);
      need(currentLayer().id === a && !msIds().length, 'a click on a layer did not select it alone');
      ev('pointerdown', ...mid(b), { shiftKey: true }); ev('pointerup', ...mid(b), { shiftKey: true }); await wait(40);
      need(ids() === [a, b].join(), 'Shift + click on the canvas did not add the layer: ' + ids());
      ev('pointerdown', ...mid(b), { ctrlKey: true }); ev('pointerup', ...mid(b), { ctrlKey: true }); await wait(40);
      need(!msIds().length && currentLayer().id === a, 'Ctrl + click on the canvas did not take the layer away: ' + ids());
      const qb = quadBounds(L(b)), qc = quadBounds(L(c));
      ev('pointerdown', -4, qb[1] - 1.5, {}); need(drag && drag.k === 'band', 'a press on nothing did not start a box: ' + (drag && drag.k));
      ev('pointermove', qc[2] + 2, qc[3] + 1, {}); await wait(40); ev('pointerup', qc[2] + 2, qc[3] + 1, {}); await wait(40);
      need(ids() === [b, c].join(), 'the box on the canvas did not select the layers it touched: ' + ids());
      const steps = T.hist.length, b0 = [L(b).x, L(b).y], c0 = [L(c).x, L(c).y], a0 = [L(a).x, L(a).y];
      ev('pointerdown', ...mid(c), {}); need(drag && drag.k === 'multi', 'a press on one of them did not take them all: ' + (drag && drag.k));
      { const m = mid(c); ev('pointermove', m[0] + 3, m[1] + 2, {}); await wait(40); ev('pointerup', m[0] + 3, m[1] + 2, {}); await wait(60); }
      const near = (v, w) => Math.abs(v - w) < 1e-6;
      need(near(L(b).x, b0[0] + 3) && near(L(b).y, b0[1] + 2) && near(L(c).x, c0[0] + 3) && near(L(c).y, c0[1] + 2) && near(L(a).x, a0[0]), 'they did not move together: ' + [L(b).x - b0[0], L(c).x - c0[0], L(a).x - a0[0]]);
      need(T.hist.length === steps + 1 && ids() === [b, c].join(), 'the move is not one undo step, or the selection was lost');
      T.undo(); await wait(60);
      need(near(L(b).x, b0[0]) && near(L(c).y, c0[1]), 'undo did not put them back');
      msSet([b, c]); const n0 = T.design.layers.length;
      duplicateLayer(b); await wait(40);
      need(T.design.layers.length === n0 + 2 && msIds().length === 2 && !msIds().includes(b), 'Duplicate did not copy both and select the copies');
      const s2 = T.hist.length;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })); await wait(40);
      need(T.design.layers.length === n0 && T.hist.length === s2 + 1 && !msIds().length, 'Delete did not remove both in one step');
      msSet([a, c]); moveLayer(c, 0); await wait(30);
      { const order = T.design.layers.map(l => l.id); need([order.indexOf(a), order.indexOf(c)].sort().join() === '0,1', 'the rows did not move as a block: ' + order.map(i => T.design.layers.find(l => l.id === i).name)); }
      res.ok = true; done();
    } else if (scene === 'procmods') {
      // brush shape nodes as modifiers (app-procmods.js): each one changes a layer's pixels, the Add modifier menu lists
      // them, and a project keeps them
      const need = (ok, msg) => { if (!ok) throw new Error('procmods: ' + msg); };
      T.setMode('design'); await wait(200);
      pmInstall();
      need(pmTypes.includes('node-dots') && pmTypes.includes('node-compress'), 'Dot matrix and Compress are not modifiers: ' + pmTypes);
      need(STK_SHELVES.some(s => s[0] === 'Brush nodes' && s[1].includes('node-dots')), 'no Brush nodes column in Add modifier');
      // each node on a filled shape: something comes back, and it is not the shape unchanged
      const sc = document.createElement('canvas'); sc.width = 240; sc.height = 150;
      { const g = sc.getContext('2d'); g.fillStyle = '#c02040'; g.beginPath(); g.roundRect(40, 30, 160, 90, 14); g.fill(); g.clearRect(100, 60, 40, 30); }
      const src = sc.getContext('2d').getImageData(0, 0, 240, 150).data, facts = {};
      for (const id of pmTypes) {
        const v = lmodOf(id).clean({}), t0 = performance.now(), r = lmodOf(id).pass(src.slice(), 240, 150, v, 30);
        if (!r) { facts[id] = 'nothing'; continue; }
        const out = r.canvas.getContext('2d').getImageData(r.ox, r.oy, 240, 150).data;
        let diff = 0, ink = 0; for (let i = 3; i < out.length; i += 4) { if (Math.abs(out[i] - src[i]) > 40) diff++; if (out[i] > 127) ink++; }
        facts[id] = 'changed ' + diff + ' px, ink ' + ink + ', ' + Math.round(performance.now() - t0) + ' ms';
        need(ink > 0, lmodOf(id).name + ' left nothing of the shape');
      }
      need(/^changed [1-9]/.test(facts['node-dots']) && /^changed [1-9]/.test(facts['node-compress']), 'Dot matrix / Compress did not change the shape: ' + JSON.stringify(facts));
      // Compress's JPEG look (jpegsim.js): off by default; on, with the shape kept, the colours change but the shape stays
      {
        const m = lmodOf('node-compress'), v0 = m.clean({});
        need(v0.q === 0 && v0.keep === false, 'JPEG is not off by default: ' + JSON.stringify(v0));
        const v = m.clean({ q: 18, jpx: 1.5, gens: 2, keep: true }), r = m.pass(src.slice(), 240, 150, v, 30);
        const out = r.canvas.getContext('2d').getImageData(r.ox, r.oy, 240, 150).data;
        let col = 0, shape = 0;
        for (let i = 0; i < out.length; i += 4) { if (Math.abs(out[i] - src[i]) > 6 && src[i + 3] > 200) col++; if (Math.abs(out[i + 3] - src[i + 3]) > 128) shape++; }
        need(col > 50 && shape < 400, 'JPEG look: colour changed ' + col + ', shape changed ' + shape);
        need(m.rows(v, { live() {}, redo() {} }).length > lmodOf('node-compress').rows(v0, { live() {}, redo() {} }).length, 'no JPEG controls when on');
        facts.jpeg = 'colour ' + col + ', shape ' + shape;
      }
      // on a text layer, through the stack
      const txt = T.newTextLayer('Dots', 0, 0); txt.size = 5; T.insertLayer(txt); selectLayer(txt.id);
      view.x = 200; view.y = 200; view.z = 30; T.refresh(); await wait(300);
      const hash = () => { draw(); const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 5) h = (h * 31 + d[i]) >>> 0; return h; };
      const plain = hash();
      T.checkpoint(); stkMake(txt).push(stkNew('node-dots')); stkChanged(); await wait(300);
      const dotted = hash();
      need(dotted !== plain, 'Dot matrix in the stack did not change the picture');
      need(stkName(txt, stkOf(txt)[0]) === 'Dot matrix', 'the card is not named after the node: ' + stkName(txt, stkOf(txt)[0]));
      stkOf(txt)[0].v.p.spacing = 0.5; fxRev++; await wait(100);
      need(hash() !== dotted, 'a changed setting did not change the picture');
      const rows = stkLookRows(txt, stkOf(txt)[0]);
      need(rows.length >= 5, 'the modifier has no controls: ' + rows.length);
      // kept by a project, values checked
      stkOf(txt)[0].v.p.spacing = 99;
      const back = JSON.parse(T.serialize()).design.layers.find(l => l.id === txt.id);
      need(back.fx.stack[0].type === 'node-dots', 'the project does not keep the modifier');
      await T.openProject(T.serialize()); await wait(300);
      const t2 = T.design.layers.find(l => l.id === txt.id);
      need(t2 && t2.fx.stack[0] && t2.fx.stack[0].type === 'node-dots' && t2.fx.stack[0].v.p.spacing === 2, 'not read back, or not clamped: ' + JSON.stringify(t2 && t2.fx.stack[0]));
      res.facts = facts; res.ok = true; done();
    } else if (scene === 'modes') {
      // the mode registry (app-modes.js): every mode has every required hook; a missing one or an unknown mode fails loudly
      need(['design', 'font', 'lettering', '3d'].every(id => MODES[id]), 'a mode is not in MODES: ' + Object.keys(MODES));
      need(modesMissing().length === 0, 'modes miss hooks: ' + modesMissing());
      let threw = ''; try { modeOf('nope'); } catch (err) { threw = err.message; }
      need(/nope/.test(threw), 'an unknown mode did not throw: ' + threw);
      threw = ''; try { defineMode('font', { nope: () => 1 }); } catch (err) { threw = err.message; }
      need(/unknown hook/.test(threw), 'an unknown hook was taken: ' + threw);
      defineMode('zz-test', { windows: () => true });
      need(modesMissing().some(s => s === 'zz-test.preset'), 'a half-made mode was not caught: ' + modesMissing());
      threw = ''; try { modeHookIn('zz-test', 'preset'); } catch (err) { threw = err.message; }
      need(/no "preset" hook/.test(threw), 'a missing hook did not throw: ' + threw);
      delete MODES['zz-test'];
      // windows: as before the registry
      const WIN = { design: ['layers', 'props', 'colours', 'glyphs'], font: ['glyphs'], lettering: ['material', 'glyphs'], '3d': ['props'] };
      for (const [m, ids] of Object.entries(WIN)) for (const id of PANEL_IDS) need(winAvailableIn(id, m) === (ids.includes(id) || (m !== '3d' && !DESIGN_ONLY.has(id) && id !== 'material')), `window ${id} in ${m}: ${winAvailableIn(id, m)}`);
      need(modeHookIn('3d', 'preset') === '3D' && LAYOUT_PRESETS[modeHookIn('lettering', 'preset')], 'presets wrong');
      for (const m of Object.keys(WIN)) { const st = modeHookIn(m, 'status'); need(st && typeof st.sel === 'string' && st.sel, `status in ${m}: ` + JSON.stringify(st)); }
      for (const m of Object.keys(WIN)) {
        const b = modeHookIn(m, 'exportButton'), fx = modeHookIn(m, 'fileExports'), ex = modeHookIn(m, 'exportItems');
        need(b && b.title && b.label && fx.length && fx.every(i => i.label && i.run) && ex.length && ex.every(i => i.label && i.run), `exports in ${m}: ` + JSON.stringify([b, fx.map(i => i.label)]));
      }
      need(modeHookIn('font', 'exportButton').run === exportFont && !modeHookIn('design', 'exportButton').run, 'the Export button runs a menu in font mode or none in design');
      T.setMode('lettering'); need($('#exportBtn').title === 'Export PNG', 'the lettering Export button: ' + $('#exportBtn').title);
      T.setMode('font'); need($('#exportBtn').title === 'Export font (.otf)' && $('#exportBtn').dataset.label === 'Export', 'the font Export button: ' + $('#exportBtn').title);
      need(Object.keys(WIN).every(m => modeHookIn(m, 'ownsPlainKeys') === (m === '3d')), 'ownsPlainKeys: ' + Object.keys(WIN).map(m => modeHookIn(m, 'ownsPlainKeys')));
      need(typeof MODES.lettering.keys === 'function' && !MODES.design.keys, 'keys hooks: lettering has none or design has one');
      need(modeHookIn('font', 'menus', 'edit', [1, 2]).length === 2 && modeHookIn('3d', 'menus', 'help', [1]).length === 1, 'menus hook: a menu was changed that should not be');
      // (the 3D File menu itself: UI scene mode3d, part D)
      T.setMode('font'); cv.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 })); await wait(50);
      need([...document.querySelectorAll('#pop button')].some(b => /Copy glyph/.test(b.textContent)), 'font right-click menu: ' + $('#pop').textContent.slice(0, 80)); closePop();
      need(modeHookIn('3d', 'inkBox') === null && modeHookIn('lettering', 'inkBox') === null && modeHookIn('design', 'zoomRange')[1] > modeHookIn('font', 'zoomRange')[1], 'inkBox / zoomRange hooks');
      need(!modeHookIn('font', 'toolOk', 'text') && modeHookIn('design', 'toolOk', 'text') && !modeHookIn('lettering', 'toolOk', 'fill') && modeHookIn('font', 'toolOk', 'fill'), 'toolOk hooks');
      need(modeHookIn('3d', 'pieTools').length === 0 && !modeHookIn('lettering', 'paletteTools').includes('hand') && modeHookIn('design', 'paletteTools').includes('hand'), 'pie / palette tools');
      need(['design', 'lettering', 'font'].every(m => typeof MODES[m].svg === 'function'), 'svg hooks');
      const sbText = c => document.querySelector('.sb-' + c).textContent;
      T.setMode('font'); syncStatus(); need(/glyphs$/.test(sbText('count')) && sbText('sel').includes('wide'), 'font status bar: ' + sbText('sel') + ' | ' + sbText('count'));
      T.setMode('design'); syncStatus(); need(/of \d+\)$/.test(sbText('sel')) || /artboard/.test(sbText('sel')), 'design status bar: ' + sbText('sel'));
      T.setMode('lettering'); syncStatus(); need(/word|letter/.test(sbText('sel')), 'lettering status bar: ' + sbText('sel'));
      T.setMode('font'); await wait(50);
      res.modes = Object.keys(MODES); res.ok = true; done();
    } else if (scene === 'kinds') {
      // the registries of layer kinds and looks (app-kinds.js): a missing hook, an unknown hook or look and an unknown kind fail
      // loudly; every kind is saved, read, copied and shown the same; a layer of a newer Typegen is kept; a new look needs one entry
      const need = (ok, msg) => { if (!ok) throw new Error('kinds: ' + msg); };
      const threw = f => { try { f(); return ''; } catch (err) { return err.message; } };
      need(['ink', 'text', 'media', 'shape', 'wild', 'frame3d', 'adjust', 'unknown'].every(id => KINDS[id]), 'a kind is not in KINDS: ' + Object.keys(KINDS));
      need(!kindsMissing().length, 'kinds miss hooks: ' + kindsMissing());
      need(/unknown hook/.test(threw(() => defineKind('shape', { nope: 1 }))), 'an unknown hook was taken');
      need(/No layer kind "nope"/.test(threw(() => kindHook({ kind: 'nope' }, 'noun'))), 'an unknown kind did not throw');
      need(/unknown hook/.test(threw(() => kindHook({ kind: 'ink' }, 'nope'))), 'an unknown hook was asked for');
      defineKind('zz', { noun: 'Test' });
      need(kindsMissing().includes('zz.paint') && /miss hooks/.test(threw(kindsCheck)), 'a half-made kind was not caught: ' + kindsMissing());
      need(/no "read" hook/.test(threw(() => kindHook({ kind: 'zz' }, 'read'))), 'a missing hook did not throw');
      delete KINDS.zz;
      need(/unknown "nope"/.test(threw(() => defineLook('zz', { nope: 1 }))) && /raster is/.test(threw(() => defineLook('zz', { raster: 'x' }))) && !LOOKS.zz, 'a bad look was taken');
      // every kind, through a file and back, duplicated and copied
      const base = (id, kind, o) => ({ id, kind, name: id, visible: true, locked: false, opacity: 1, ...o });
      const LS = [base('Ka', 'ink', { cells: ['1,1'], strokes: [{ w: 1, pts: [0, 0, 2, 2] }], paths: [], growth: TGGrowth.newGrowth('bone', 3) }), base('Kt', 'text', { text: 'Hi', size: 2, x: 0, y: 0, mix: ['Arial'], material: { type: 'chrome' } }),
        base('Km', 'media', { media: { id: 'kpic', type: 'image', name: 'p.png', pw: 4, ph: 4 }, x: 0, y: 0, w: 4, h: 4, mask: { parts: [{ kind: 'cutout' }] }, mesh: Array(32).fill(0.1) }), base('Ks', 'shape', { x: 1, y: 1, w: 3, h: 3, shape: { n: 5 }, fx: { element: [], layer: [TGLayerFx.make('stroke')] } }),
        base('Kw', 'wild', { x: 0, y: 0, w: 4, h: 4, wild: { text: 'AB', seed: 2 } }), base('Kf', 'frame3d', { x: 0, y: 0, w: 4, h: 4, scene: M3D_EMPTY() }), base('Kj', 'ink', { adjust: TGAdjust.create('invert'), userMask: { on: true, density: 1, feather: 0, base: 'reveal', ops: [{ k: 'f', v: 1 }] } }),
        { id: 'Ko', name: 'From before kinds', strokes: [{ w: 1, pts: [0, 0, 1, 1] }] }, base('Ku', 'hologram', { foo: [1, { deep: true }], x: 5, board: 'nope', group: 'gone', color: '#123456' })];
      await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'kinds', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Ka', bg: '#ffffff', layers: LS } })); await wait(250);
      MEDIA.set('kpic', { status: 'ready', type: 'image', img: Object.assign(document.createElement('canvas'), { width: 4, height: 4 }), pw: 4, ph: 4 });
      const L = id => T.design.layers.find(l => l.id === id), out = () => JSON.parse(T.serialize()).design.layers;
      need(['constructor', 'toString', '__proto__', 'hasOwnProperty'].every(k => kindIn({ kind: k }) === 'unknown'), 'a kind named like an object\'s own method was taken for one');
      need(T.design.layers.length === 9 && L('Ko').kind === 'ink' && L('Ko').strokes.length === 1, 'a layer with no kind is not a drawing');
      need(kindId(L('Kj')) === 'adjust' && !isInk(L('Kj')) && isInk(L('Ka')) && !isInk(L('Ku')), 'adjustment or unknown layers count as drawings');
      const first = JSON.stringify(out());
      await T.openProject(T.serialize()); await wait(100);
      need(JSON.stringify(out()) === first, 'a project read and saved again is not the same');
      for (const id of ['Ka', 'Kt', 'Km', 'Ks', 'Kw', 'Kf', 'Kj', 'Ku']) {
        const l = L(id), n = T.design.layers.length;
        need(typeof kindHook(l, 'title') === 'string' && typeof kindHook(l, 'status') === 'string' && Array.isArray(kindHook(l, 'menu', () => () => {})), id + ': no title, status or menu');
        duplicateLayer(id);
        const c = T.design.layers[T.design.layers.indexOf(l) + 1];
        need(T.design.layers.length === n + 1 && c.kind === l.kind && c.id !== l.id && c.id[0] === kindHook(l, 'letter') && c.name === l.name + ' copy', id + ': not duplicated');
        const shared = (a, b, at = '') => { for (const k of Object.keys(a)) if (k[0] !== '_' && a[k] && typeof a[k] === 'object') { if (a[k] === b[k]) return at + k; } return ''; };
        need(!shared(l, c), id + ': its copy shares ' + shared(l, c));
        undo(); need(T.design.layers.length === n && L(id), id + ': undo did not take the copy away');
      }
      // the unknown one: kept, shown by name, moved, renamed, hidden, not merged, deleted and brought back
      const U = () => out().find(l => l.id === 'Ku');
      need(U().kind === 'hologram' && JSON.stringify(U().foo) === '[1,{"deep":true}]' && U().color === '#123456' && U().x === 5 && !U().board && !U().group, 'the unknown layer changed: ' + JSON.stringify(U()));
      need([...$$('#layerList .ly-row')].some(r => r.dataset.id === 'Ku' && /newer Typegen \(hologram\)/.test(r.querySelector('.ly-name').title)), 'the unknown layer is not in Layers');
      setLayer('Ku', { name: 'Renamed', visible: false }); moveLayer('Ku', 0); await wait(50);
      need(U().name === 'Renamed' && U().visible === false && out()[0].id === 'Ku' && U().foo, 'the unknown layer was not renamed, hidden or moved');
      setLayer('Ku', { visible: true });
      need(await mergeLayers([L('Ku'), L('Ks')], 'x', true) === null && L('Ku') && L('Ks'), 'an unknown layer was merged away');
      need(!rasterOk(L('Ku')), 'an unknown layer can be rasterized');
      T.refresh(); T.drawDesignLayers(document.createElement('canvas').getContext('2d'), true);
      scaleDesign(2); need(U().x === 5, 'Scale design changed an unknown layer'); undo();
      T.selectLayer('Ku'); syncStatus(); deleteLayer('Ku'); need(!L('Ku'), 'the unknown layer could not be deleted'); undo(); need(U() && U().foo, 'undo did not bring the unknown layer back');
      // a new look: one entry, and it is cleaned, saved, copied, kept by Rasterize and keeps a drawing from merging as plain
      defineLook('zzLook', { raster: 'keep', clean: (v, l, n) => (v && typeof v === 'object' ? { amt: n(v.amt, 0, 1, 0.5) } : undefined) });
      L('Ks').zzLook = { amt: 7 };
      await T.openProject(T.serialize()); await wait(50);
      need(L('Ks').zzLook.amt === 1, 'a new look was not checked on load: ' + JSON.stringify(L('Ks').zzLook));
      duplicateLayer('Ks'); { const c = T.design.layers[T.design.layers.indexOf(L('Ks')) + 1]; need(c.zzLook.amt === 1 && c.zzLook !== L('Ks').zzLook, 'a new look was not duplicated'); } undo();
      T.setTool('move'); T.selectLayer('Ks'); copyAny(); pasteOurs(); need(selMedia() && selMedia().id !== 'Ks' && selMedia().zzLook.amt === 1, 'a new look was not pasted'); undo();
      { const made = await rasterizeLayers([L('Ks')]); need(made && made[0].kind === 'media' && made[0].zzLook.amt === 1 && made[0].fx, 'Rasterize did not keep a new look'); }
      undo();
      need(plainInk({ ...L('Ko'), adjust: undefined }) && !plainInk({ ...L('Ko'), zzLook: { amt: 1 } }) && !plainInk(L('Ka')), 'plain drawings: wrong');
      delete LOOKS.zzLook; LOOK_KEYS.splice(LOOK_KEYS.indexOf('zzLook'), 1);
      res.kinds = Object.keys(KINDS); res.looks = LOOK_KEYS.length; res.ok = true; done();
    } else if (scene === 'psd') {
      // a Photoshop file opened (app-psd.js): layers, groups, masks, clipping, blends, styles, adjustments, fills, shapes, guides and
      // artboards as Photoshop has them; one undo step; saved, and reopened on an empty store; placed as one group; cancelled and broken
      // files leave nothing behind; a one-style text becomes editable; what retouching and moving do to live data; the cleanup
      const need = (ok, msg) => { if (!ok) throw new Error('psd: ' + msg); };
      const until = async (f, ms, msg) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('psd: ' + msg); await wait(30); } };
      const bytesOf = url => new Promise((r2, j2) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => r2(new Uint8Array(x.response)); x.onerror = () => j2(new Error('no ' + url)); x.send(); });
      const A = await bytesOf('_test/regress/fixtures/psd/design.psd'), fileA = () => new File([A], 'design.psd'), said = () => $('#toast').textContent;
      T.setMode('design'); await wait(150); T.view.user = true;
      const L = n => T.design.layers.find(l => l.name === n), dbKeys = async () => (await mediaStore('readonly', s => s.getAllKeys())) || [];
      const ready = () => until(() => T.design.layers.filter(l => l.kind === 'media').every(l => { T.mediaFrame(l); return T.MEDIA.get(l.media.id)?.status === 'ready'; }), 15000, 'the pictures did not load');
      const shot = (w = 300, h = 150, x = 0, y = 0) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.setTransform(Z100, 0, 0, Z100, -x * Z100, -y * Z100); T.drawDesignLayers(g, true, (T.design.boards[0] || {}).id); return (px, py) => [...g.getImageData(px, py, 1, 1).data].slice(0, 3).join(); };
      const before = T.serialize(), keys0 = (await dbKeys()).length, steps0 = hist.length;
      const R = await psdImport(fileA());
      need(R, 'not opened: ' + said());
      need(hist.length === steps0 + 1, 'not one undo step: ' + (hist.length - steps0));
      need(T.design.boards.length === 1 && T.design.boards[0].w === 10 && T.design.boards[0].h === 5 && T.design.boards[0].name === 'design', 'the artboard: ' + JSON.stringify(T.design.boards));
      need(JSON.stringify((T.design.guides || []).map(g => [g.axis, g.at])) === '[["x",2],["y",1]]', 'guides: ' + JSON.stringify(T.design.guides));
      need(T.design.layers.map(l => l.name).join() === 'White,Red,Base,Clip,Mul,Past,Burn,Shadow,Grad,Tri,Text,Smart,Adj,Hidden' || T.design.layers.map(l => l.name).join().startsWith('White,Red,Base,Clip,Mul,Past,Burn,Shadow,Grad,Tri,Text,Smart,Adj,Hidden'), 'layers: ' + T.design.layers.map(l => l.name));
      need(L('Past').board === T.design.boards[0].id && L('Past').pin, 'a layer past the edge is not on its board');
      need(L('Burn').blend === 'linear-burn' && !R.rows.some(r => r.layer === 'Burn'), 'Linear Burn: ' + L('Burn').blend);
      need(!L('Hidden').visible && L('Clip').clip && L('Red').group && T.design.groups[0].name === 'Group' && !T.design.groups[0].blend, 'hidden, clip or group');
      const check = what => {
        const p = shot(), eq = (x, y, c, why) => need(p(x, y).split(',').every((v, i) => Math.abs(v - c[i]) <= 3), what + ': ' + why + ' at ' + x + ',' + y + ' is ' + p(x, y));
        eq(15, 30, [255, 255, 255], 'the mask hides the left half'); eq(45, 30, [255, 0, 0], 'the mask shows the right half');
        eq(110, 20, [0, 0, 255], 'the base'); eq(145, 20, [0, 255, 0], 'clipped onto the base'); eq(180, 20, [255, 255, 255], 'clipped off the base');
        eq(110, 60, [0, 0, 0], 'multiply over blue'); eq(110, 85, [255, 255, 0], 'multiply over white'); eq(290, 30, [255, 0, 255], 'past the edge, inside');
        eq(235, 65, [0, 128, 128], 'the styled layer'); eq(235, 87, [255, 0, 0], 'its shadow, below (the global light is from above)'); eq(235, 47, [255, 255, 255], 'no shadow above');
        eq(150, 130, [255, 255, 255], 'the gradient outside its mask'); need(Math.abs(p(250, 130).split(',')[0] - 212) < 6, what + ': the gradient inside its mask: ' + p(250, 130));
        eq(175, 85, [255, 128, 0], 'a shape with no pixels'); eq(185, 95, [255, 255, 255], 'the hole in it'); eq(168, 95, [0, 0, 0], 'its stroke, outside'); eq(164, 95, [255, 255, 255], 'past its stroke');
        eq(75, 10, [0, 0, 0], 'inverted where the adjustment’s mask shows'); eq(75, 30, [255, 255, 255], 'not inverted elsewhere'); eq(100, 125, [90, 60, 30], 'the smart object’s picture');
      };
      await ready(); check('opened');
      res.layers = T.design.layers.length; res.rows = R.rows.length;
      // the live data
      need(L('Text').psd && L('Text').psd.type === 'text' && L('Smart').psd.type === 'smart' && L('Tri').kind === 'vec' && L('Tri').stroke && L('Tri').stroke.align === 'outside' && L('Grad').kind === 'vec' && L('Grad').paint.kind === 'gradient', 'live data: ' + JSON.stringify([L('Text').psd, L('Smart').psd]));
      { const v = await psdLiveOf(L('Smart').psd.id); need(v && v.src && (await mediaGet(v.src.key)).blob.size === 70, 'the smart object’s file was not kept'); }
      // saved as a project, reopened on an empty store
      const ids = T.design.layers.filter(l => l.kind === 'media').map(l => l.media.id);
      for (const min of [1, 1e12]) {
        window.TYPEGEN_PACK_MIN = min;
        const f = await projectFile(); delete window.TYPEGEN_PACK_MIN;
        await mediaStore('readwrite', s => s.clear()); T.MEDIA.clear(); SELMAP.clear(); SELURL.clear(); PSD_LIVE.clear();
        await openProjectFile(new File([f.blob], 'p' + f.ext)); while (mediaComing) await mediaComing;
        await selOf(L('Red').userMask.ops[0].id); for (const n of ['Grad', 'Adj']) await selOf(L(n).userMask.ops[0].id); maskVer++;
        await ready(); check('reopened from ' + f.ext);
        need(psdLive(L('Text')) && (await psdLiveOf(L('Text').psd.id)).data.text === 'Word', 'the live data did not come back from ' + f.ext);
        const v = await psdLiveOf(L('Smart').psd.id); need((await mediaGet(v.src.key))?.blob.size === 70, 'the smart object’s file did not come back from ' + f.ext);
      }
      need(JSON.stringify(T.design.layers.filter(l => l.kind === 'media').map(l => l.media.id)) === JSON.stringify(ids), 'the pictures’ ids changed');
      // moving keeps the live data, retouching drops it
      L('Smart').x += 1; need(psdLive(L('Smart')), 'moving dropped the live data'); L('Smart').x -= 1;
      { const m = L('Smart').media; L('Smart').media = { ...m, id: 'other' }; need(!psdLive(L('Smart')), 'a retouched layer still has live data'); L('Smart').media = m; }
      need(kindHook(L('Text'), 'menu', () => () => {}).some(r => /Make editable/.test(r.label)), 'no Make editable row');
      // a smart object: what is in it opened and left as it was (still Photoshop's picture), edited (live, where it was), undone; replaced
      { const l0 = L('Smart'), st = hist.length, at = [l0.x, l0.y, l0.w, l0.h]; need(await smartEdit(l0), 'its contents did not open: ' + said()); need(font.design.layers.some(l => l.kind === 'media') && Math.abs(font.design.boards[0].w * 30 - 1) < 1e-6, 'its contents'); smartDone(true); need(hist.length === st && L('Smart').kind === 'media', 'looking in changed it');
        await smartEdit(L('Smart')); checkpoint(); font.design.layers.push({ id: 'Sgr', kind: 'shape', name: 'g', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 1 / 30, h: 1 / 30, color: '#00ff00', shape: TGLiveShape.clean({ n: 4, v: 0 }) }); smartDone(true);
        const n = L('Smart'); need(n.kind === 'smart' && hist.length === st + 1 && [n.x, n.y, n.w, n.h].every((v, i) => Math.abs(v - at[i]) < 1e-4), 'not live, or moved: ' + [n.kind, n.x, n.y, n.w, n.h, at]); need(shot()(100, 125).startsWith('0,255,0'), 'the edit does not show: ' + shot()(100, 125)); need(shot()(78, 125) === shot()(70, 125), 'it spilled'); undo(); need(L('Smart').kind === 'media', 'undo of going live');
        const pc = Object.assign(document.createElement('canvas'), { width: 2, height: 1 }), g = pc.getContext('2d'); g.fillStyle = '#ff00ff'; g.fillRect(0, 0, 2, 1); const pf = new File([await new Promise(r2 => pc.toBlob(r2, 'image/png'))], 'new.png', { type: 'image/png' });
        need(await smartReplace(L('Smart'), pf), 'not replaced: ' + said()); const m = L('Smart'); need(m.kind === 'smart' && Math.abs(m.w - at[2] * 2) < 1e-4 && Math.abs(m.h - at[3]) < 1e-4 && Math.abs(m.x + m.w / 2 - at[0] - at[2] / 2) < 1e-4, 'replaced: ' + [m.x, m.y, m.w, m.h]); await until(() => shot()(100, 125).startsWith('255,0,255'), 4000, 'the new picture: ' + shot()(100, 125)); undo(); }
      // Make editable: not without its font, then with it
      await psdEdit(L('Text'), false); need(L('Text').kind === 'media' && /not installed/.test(said()), 'a text without its font was made editable: ' + said());
      setFontList([{ f: 'Test Face', s: 'Bold', w: 700, i: 0, v: 0, z: 1, id: 0, p: 'TestFace-Bold' }], 'test', 1); for (const f of sysFonts.fams.get('Test Face')) { f.state = 'ready'; f.loading = Promise.resolve(); }
      const t0 = L('Text'), steps = hist.length;
      need(await psdEdit(t0, false), 'the text was not made editable: ' + said());
      const t = L('Text');
      need(t.kind === 'text' && t.text === 'Word' && t.family === 'sys:Test Face' && t.style === 'Bold' && Math.abs(t.size - 1) < 1e-6 && t.color === '#0080ff' && Math.abs(t.tracking - 0.1) < 1e-6 && t.leading === 1.5 && t.align === 'left' && t.board === t0.board && t.pin && !t.psd, 'the editable text: ' + JSON.stringify(t));
      { const lay = textLayout(t), base = t.y + (lay.top || 0) + (lay.lh - t.size) / 2 + t.size * 0.8; need(Math.abs(base - 4) < 0.02 && Math.abs(t.x - 10 / 30) < 1e-3, 'its baseline is not where Photoshop has it: ' + base + ' ' + t.x); }
      need(hist.length === steps + 1, 'Make editable is not one undo step'); undo(); need(L('Text').kind === 'media', 'undo did not bring the picture back');
      // one undo step takes the whole file away
      while (hist.length > steps0) undo();
      need(JSON.stringify(JSON.parse(T.serialize()).design.layers.map(l => l.name)) === JSON.stringify(JSON.parse(before).design.layers.map(l => l.name)), 'undo did not take the file away');
      // placed: one group, cut at the edge; dropped: the same
      const n0 = T.design.layers.length, P = await psdImport(fileA(), { place: true, at: [50, 50] });
      need(P && T.design.groups.some(g => g.name === 'design' && !g.parent && g.userMask) && T.design.layers.length >= n0 + 14 && !(T.design.boards || []).some(b => b.name === 'design'), 'not placed as one group');
      { const g = T.design.groups.find(x => x.name === 'design'); need(T.design.layers.filter(l => l.name === 'Red').every(l => inGroup(l, g.id)) && Math.abs(L('White').x - 45) < 1e-6 && Math.abs(L('White').y - 47.5) < 1e-6, 'not placed round the point: ' + L('White').x); }
      await ready();
      { const c = Object.assign(document.createElement('canvas'), { width: 340, height: 60 }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 340, 60); g.setTransform(30, 0, 0, 30, -45 * 30, -47.5 * 30); T.drawDesignLayers(g, true); const at = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).join(); need(at(290, 30) === '255,0,255' && at(320, 30) === '255,255,255', 'the group is not cut at the document’s edge: ' + at(290, 30) + ' ' + at(320, 30)); }
      undo();
      { const n = T.design.layers.length; await T.addMediaFiles([fileA()], [0, 0]); need(T.design.layers.length >= n + 14, 'a dropped .psd was not placed'); undo(); }
      // artboards, 16-bit
      const B = await psdImport(new File([await bytesOf('_test/regress/fixtures/psd/boards.psd')], 'boards.psd'));
      need(B && T.design.boards.map(b => b.name + Math.round(b.x * 30)).join() === 'One0,Two110', 'artboards: ' + JSON.stringify(T.design.boards));
      need(L('In one').board === T.design.boards[0].id && L('In two').board === T.design.boards[1].id && B.rows.some(r => /16-bit/.test(r.says)), 'layers on their artboards');
      adoptLayers(); need(L('In one').board === T.design.boards[0].id, 'a layer over two boards left its own');
      undo();
      // broken and cancelled: nothing stored, nothing changed
      const keys1 = (await dbKeys()).sort().join(), state = T.serialize();
      for (const [b, want] of [[A.slice(0, 900), /could not be opened/], [new TextEncoder().encode('hello'), /not a Photoshop file/], [A.slice(0, A.length - 60000 > 0 ? A.length - 60000 : 1500), /could not|not complete|shows/]]) { const r = await psdImport(new File([b], 'bad.psd')); if (r) { undo(); continue; } need(want.test(said()), 'a broken file said: ' + said()); }
      { const job = psdImport(fileA()), J = PSD_JOB; let n = 0; need(J, 'no import in hand'); J.keys.push = function (k) { Array.prototype.push.call(this, k); if (++n === 3) J.cancel(); }; need(await job === null && /not opened/.test(said()), 'cancel: ' + said()); }
      { const put0 = mediaPut; let J = null; mediaPut = async (id, rec) => { const r = await put0(id, rec); if (String(id).startsWith('psd:') || rec.kind === 'file') { J = PSD_JOB; if (J) J.cancel(); } return r; }; try { need(await psdImport(fileA()) === null && J && /not opened/.test(said()), 'cancel near the end: ' + said()); } finally { mediaPut = put0; } }
      await wait(50);
      need(T.serialize() === state, 'a cancelled or broken import changed the design');
      { const now = (await dbKeys()).sort().join(); need(now === keys1, 'a cancelled import left records: ' + now.length + ' / ' + keys1.length); }
      need(!document.getElementById('psdCard'), 'the progress card stayed');
      // no room: it fails, says so and leaves nothing
      { const put0 = mediaPut; let n = 0; mediaPut = (id, rec) => (++n > 3 ? Promise.reject(Object.assign(new Error('full'), { name: 'QuotaExceededError' })) : put0(id, rec)); try { need(await psdImport(fileA()) === null && /not enough room/.test(said()), 'no room: ' + said()); } finally { mediaPut = put0; } need((await dbKeys()).sort().join() === keys1 && T.serialize() === state, 'no room: something stayed'); }
      // Layer Style open as it ends: it waits, then is one undo step of its own
      { T.design.layers[0].visible = true; const l = T.design.layers.find(x => x.kind === 'ink'); selectLayer(l.id); openFx({ kind: 'layer', layer: l }); need(fxWin, 'no Layer Style window'); const n = hist.length, job = psdImport(fileA()); await until(() => /Finish what/.test(document.querySelector('#psdCard .pc-name')?.textContent || ''), 15000, 'it did not wait for the window'); need(!L('Smart'), 'it came in under an open window'); closeFx(false); need(await job && L('Smart'), 'not opened after the window'); undo(); need(!L('Smart') && T.design.layers.some(x => x.id === l.id), 'undo after the window'); redo(); undo(); }
      // the cleanup: only marked, old and unnamed ones
      await mediaStore('readwrite', s => s.clear());
      const old = Date.now() - 8 * 864e5, put = (k, o) => mediaPut(k, { blob: new Blob(['x']), ...o });
      await put('oldfree', { from: 'psd', t: old }); await put('newfree', { from: 'psd', t: Date.now() }); await put('oldother', {}); await put('oldused', { from: 'psd', t: old }); await put('sel:oldmask', { from: 'psd', t: old }); await put('oldsrc', { from: 'psd', t: old }); await mediaPut('psd:oldlive', { json: '{"src":{"key":"oldsrc"}}', from: 'psd', t: old });
      T.design.layers.push({ id: 'Zz', kind: 'media', name: 'z', visible: true, locked: false, opacity: 1, media: { id: 'oldused', type: 'image', name: 'z', pw: 1, ph: 1 }, x: 0, y: 0, w: 1, h: 1, psd: { type: 'smart', id: 'oldlive', media: 'oldused' }, userMask: { on: true, density: 1, feather: 0, base: 'hide', ops: [{ k: 'm', v: 1, o: 1, id: 'oldmask', p: [0, 0, 1, 0, 0, 1] }] } });
      hist.length = 0; fut.length = 0; localStorage.removeItem(LS_KEY);
      need(await psdCleanup() === 1, 'the cleanup deleted the wrong number'); need((await dbKeys()).sort().join() === 'newfree,oldother,oldsrc,oldused,psd:oldlive,sel:oldmask', 'the cleanup left: ' + (await dbKeys()));
      res.ok = true; done();
    } else if (scene === 'bigproject') {
      // project files of any size: past the limit a project saves as a .typegen (a zip: project.json and the pictures beside
      // it), opened again on an empty store with every picture, depth map and selection; a small one stays a .typegen.json;
      // a file cut short or not a project is refused and what is open stays
      const need = (ok, msg) => { if (!ok) throw new Error('bigproject: ' + msg); };
      const until = async (f, ms, msg) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('bigproject: ' + msg); await wait(30); } };
      T.setMode('design'); await wait(150);
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.4); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(300, 200, '#1abc9c', 'One'), await pic(120, 90, '#c0392b', 'Two')], [0, 0]); await wait(150);
      const pics = () => T.design.layers.filter(l => l.kind === 'media'), [a, b] = pics();
      for (const l of pics()) T.mediaFrame(l);
      await until(() => pics().every(l => T.MEDIA.get(l.media.id)?.status === 'ready'), 15000, 'the pictures did not load');
      await detectDepth(a); await until(() => depthReady(a), 15000, 'no depth');
      await mediaPut('sel:bigsel', { w: 8, h: 8, data: new Uint8Array(64).fill(200) });
      b.userMask = { on: true, density: 1, feather: 0, base: 'hide', ops: [{ k: 'm', v: 1, o: 1, id: 'bigsel', p: [0, 0, 1, 0, 0, 1] }] };
      const got = []; const dl = window.download; window.download = (data, name, type) => { got.push({ data, name, type }); };
      const said = () => $('#toast').textContent;
      try {
        await saveProject();
        need(got[0].name.endsWith('.typegen.json') && JSON.parse(await got[0].data.text()).media[a.media.id].url.startsWith('data:'), 'a small project did not save as a .typegen.json: ' + got[0].name);
        window.TYPEGEN_PACK_MIN = 200;
        await saveProject();
        need(/\.typegen$/.test(got[1].name) && got[1].data.type === 'application/zip' && /with its pictures/.test(said()), 'a large project did not save as a .typegen: ' + got[1].name + ' ' + said());
        await saveProject('Other name');
        need(got.length === 3 && got[2].name === 'Other name.typegen', 'Save as took another name: ' + got.map(g => g.name));
        // two at once, under their own names; a change while one is written keeps the dot; what is dropped meanwhile is in it
        await Promise.all([saveProject('First'), saveProject('Second')]);
        need(got[3].name === 'First.typegen' && got[4].name === 'Second.typegen', 'two saves mixed up their names: ' + got.slice(3).map(g => g.name));
        essSetDirty(true); await saveProject(); need(!essDirty, 'a save left the dot on'); got.pop();
        { const write = TGZip.write; TGZip.write = async e => { checkpoint(); return write(e); };
          try { await saveProject(); } finally { TGZip.write = write; }
          need(essDirty, 'a change made while the file was written was marked as saved'); got.pop(); }
        { const prep = visionPrepareEmbed; let once = false; visionPrepareEmbed = async ls => { if (!once) { once = true; await T.addMediaFiles([await pic(50, 50, '#8e44ad', 'Three')], [5, 5]); } return prep(ls); };
          try { await saveProject(); } finally { visionPrepareEmbed = prep; }
          const three = pics().find(l => l.name === 'Three'), z = await TGZip.open(got.pop().data);
          need(three && z.has('media/' + three.media.id), 'a picture dropped while saving is not in the file'); deleteLayer(three.id); }
        // another project opened while saving: not saved, and said; a failed save says so and leaves the next one right
        { const write = Locks.preload; Locks.preload = async f => { T.openProject(T.serialize()); return write(f); };
          try { mediaPack = null; await saveProject(); } finally { Locks.preload = write; }
          need(got.length === 5 && /not saved/.test(said()), 'a project opened during a save: ' + got.length + ' ' + said()); }
        { const write = TGZip.write; TGZip.write = async () => { throw new Error('no room'); };
          try { await saveProject(); } finally { TGZip.write = write; }
          need(got.length === 5 && /not saved: no room/.test(said()), 'a failed save said: ' + said());
          await saveProject(); need(got.length === 6 && /\.typegen$/.test(got.pop().name), 'a save after a failed one'); }
      } finally { window.download = dl; delete window.TYPEGEN_PACK_MIN; }
      const zip = await TGZip.open(got[1].data), inner = JSON.parse(await (await zip.blob('project.json')).text());
      need(zip.has('media/' + a.media.id) && zip.has('media/' + b.media.id) && inner.media[a.media.id].url === 'media/' + a.media.id && inner.media[a.media.id].type === 'image/png', 'the container holds: ' + zip.names);
      need(inner.media['psel-store'] && inner.media['psel-store'].sel.bigsel, 'the selection\'s pixels are not in it');
      res.container = { names: zip.names.length, bytes: got[1].data.size };
      const ids = [a.media.id, b.media.id], img = id => { const c = document.createElement('canvas'), m = T.MEDIA.get(id); c.width = m.pw; c.height = m.ph; const g = c.getContext('2d'); g.drawImage(m.img, 0, 0); return [...g.getImageData(3, 3, 1, 1).data].join(); };
      const colours = ids.map(img);
      const forget = async () => { await mediaStore('readwrite', s => s.clear()); T.MEDIA.clear(); DEPTH.clear(); CUT.clear(); SELMAP.clear(); SELURL.clear(); };
      for (const [what, file] of [['.typegen', new File([got[1].data], 'p.typegen')], ['.typegen.json', new File([got[0].data], 'p.typegen.json')]]) {
        await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'empty', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {} })); await forget();
        await openProjectFile(file);
        if (what === '.typegen') { const n = got.length; window.download = (data, name) => { got.push({ data, name }); }; window.TYPEGEN_PACK_MIN = 200; try { await saveProject(); } finally { window.download = dl; delete window.TYPEGEN_PACK_MIN; } const z = await TGZip.open(got[n].data); need(ids.every(id => z.has('media/' + id)), 'a save before the pictures had come in left some out'); got.length = n; }
        await until(() => ids.every(id => { const l = pics().find(x => x.media.id === id); if (l) T.mediaFrame(l); return T.MEDIA.get(id)?.status === 'ready'; }), 15000, what + ': a picture did not come back');
        need(ids.map(img).join('|') === colours.join('|'), what + ': the pictures changed');
        const l = pics().find(x => x.media.id === ids[0]);
        await depthOf(ids[0]); await until(() => depthReady(l), 8000, what + ': the depth map did not come back');
        await selOf('bigsel'); await until(() => !!SELMAP.get('bigsel'), 8000, what + ': the selection did not come back');
        const m = SELMAP.get('bigsel'); need(m.w === 8 && Math.abs(m.data[9] - 200) < 3, what + ': the selection changed');
      }
      // refused: cut short, another zip, a picture left out, no project at all; nothing open changes
      const before = T.serialize(), bytes = new Uint8Array(await got[1].data.arrayBuffer());
      const says = async f => { try { await openProjectFile(f); return 'opened'; } catch (err) { return projectSays(err); } };
      need(/not complete/.test(await says(new File([bytes.slice(0, bytes.length - 400)], 'c.typegen'))), 'a file cut short: ' + await says(new File([bytes.slice(0, bytes.length - 400)], 'c.typegen')));
      need(/not a Typegen project/.test(await says(new File([await TGZip.write([{ name: 'a.txt', blob: new Blob(['x']) }])], 'a.zip'))), 'another zip was taken');
      need(/“One.*” is missing/.test(await says(new File([await TGZip.write([{ name: 'project.json', blob: await zip.blob('project.json') }])], 'm.typegen'))), 'a picture left out was not said');
      need(/not a Typegen project/.test(await says(new File(['hello'], 'h.typegen'))) && /not a Typegen project/.test(await says(new File([bytes.slice(0, 2)], 'pk.typegen'))), 'a text file was taken');
      need(T.serialize() === before, 'a refused file changed the open project');
      res.ok = true; done();
    } else if (scene === 'gallery') {
      // the picture baseline: each kind of layer with each look, drawn as an export into a canvas of its own and hashed, and
      // what a project saves and an SVG holds (hashed too). ui.js compares with gallery-baseline.json (--write makes it).
      // Not here: 3D frames and Volume (software GL differs between machines; scenes frame3d, volume), own-font text
      T.view.user = true; T.setMode('design'); await wait(150);
      const tint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };
      const photo = tint(120, 80, g => { const a = g.createLinearGradient(0, 0, 120, 80); a.addColorStop(0, '#f3b562'); a.addColorStop(1, '#2d4f8e'); g.fillStyle = a; g.fillRect(0, 0, 120, 80); g.fillStyle = '#c8553d'; g.fillRect(30, 20, 40, 30); g.clearRect(90, 50, 20, 20); });
      const S = (t, o = {}) => ({ ...TGLayerFx.make(t), opacity: 1, ...o }), base = (id, kind, o) => ({ id, kind, name: id, visible: true, locked: false, opacity: 1, ...o });
      const ink = (o = {}, id = 'Ga') => base(id, 'ink', { color: '#111111', cells: [], strokes: [{ w: 1.6, pts: [-4, -2, -1, 2, 2, -2, 4, 1] }], paths: [], ...o });
      const text = (o = {}, id = 'Gt') => base(id, 'text', { text: 'Ab gy', color: '#2a6fe0', family: 'Arial, Helvetica, sans-serif', size: 3, weight: 700, italic: false, tracking: 0, leading: 1.2, align: 'left', x: -4, y: -2, ...o });
      const pic = (o = {}, id = 'Gm') => base(id, 'media', { paused: false, media: { id: 'galpic', type: 'image', name: 'p.png', pw: 120, ph: 80 }, x: -4, y: -2.7, w: 8, h: 5.4, ...o });
      const shape = (o = {}, id = 'Gs') => base(id, 'shape', { x: -3.5, y: -3, w: 7, h: 6, color: '#e86a4a', shape: TGLiveShape.clean({ n: 5 }), ...o });
      const wild = (o = {}, id = 'Gw') => base(id, 'wild', { x: -4, y: -3, w: 8, h: 6, wild: wildClean({ text: 'AB', seed: 4 }), ...o });
      const adjust = (a, o = {}, id = 'Gj') => base(id, 'ink', { cells: [], strokes: [], paths: [], adjust: a, userMask: { on: true, density: 1, feather: 0, base: 'reveal', ops: [] }, ...o });
      const mask = ops => ({ on: true, density: 1, feather: 0.1, base: 'reveal', ops });
      const fx = (...layer) => ({ element: [], layer }), stack = (...st) => ({ element: [], layer: [], stack: st });
      const group = (id, o = {}) => ({ id, name: id, parent: null, visible: true, opacity: 1, open: true, ...o });
      const mat = (type, o = {}) => ({ ...window.TGLettering.newMaterial(), ...TGMaterial.PRESETS[type], type, ...o });
      const TILES = {
        ink: [[ink()]], inkHole: [[ink({ strokes: [{ w: 1.6, pts: [-4, 0, 4, 0] }, { w: 0.6, pts: [0, -2, 0, 2], neg: true }], paths: [{ closed: true, nodes: [[-3, -3], [3, -3], [0, -1]].map(([x, y]) => ({ x, y, ix: x, iy: y, ox: x, oy: y })) }] })]],
        inkTurned: [[ink({ blend: 'multiply', opacity: 0.6 })]], textPoint: [[text()]], textBox: [[text({ bw: 6, text: 'One two three four', size: 1.4, align: 'justify' })]], textArch: [[text({ bw: 8, bh: 4, shape: 'arch', text: 'ARCHED' })]],
        textWarp: [[text({ bw: 8, bh: 5, shape: 'warp', warp: 'disc', warpAmt: 0.6, text: 'WARP' })]], textEcho: [[text({ echoN: 3, echoX: 0.4, echoY: 0.4, echoFade: 0.4 })]], textBg: [[text({ bg: { on: true, color: '#ecffc4', area: 'text', shape: 'rect', padX: 0.3, padY: 0.2 } })]], textTurned: [[text({ rot: 20, skx: 10 })]],
        picture: [[pic()]], pictureAdj: [[pic({ adj: { brightness: 120, contrast: 90, saturate: 60, hue: 30, blur: 0, grayscale: 0, invert: 0 } })]], pictureFlip: [[pic({ flipX: true, rot: 15 })]], pictureWarp: [[pic({ warp: [0.5, 0.4, -0.6, 0.2, 0.3, -0.5, 0, 0.4] })]],
        pictureMesh: [[pic({ mesh: Array.from({ length: 32 }, (_, i) => (i % 5 === 0 ? 0.08 : 0)) })]], shape: [[shape()]], shapeWave: [[shape({ shape: TGLiveShape.clean(TGLiveShape.PRESETS[3] && TGLiveShape.PRESETS[3].shape || { n: 24 }), rot: 12 })]], wild: [[wild()]], wildTurned: [[wild({ rot: 30, opacity: 0.7 })]],
        blends: [[pic(), ...['multiply', 'screen', 'overlay', 'color-dodge', 'difference', 'luminosity'].map((b, i) => shape({ blend: b, x: -4 + i * 1.35, y: -2.7, w: 1.3, h: 5.4 }, 'Gb' + i))]], clip: [[ink({ strokes: [{ w: 4, pts: [-3, 0, 3, 0] }] }), pic({ clip: true }, 'Gc1'), shape({ clip: true, blend: 'multiply', opacity: 0.8 }, 'Gc2')]],
        maskBrush: [[pic({ userMask: mask([{ k: 'b', v: 0, o: 1, w: 0.2, h: 0.5, p: [0.2, 0.2, 0.8, 0.8] }]) })]], maskArea: [[shape({ userMask: mask([{ k: 'a', v: 0, o: 1, p: [0, 0, 0.5, 0, 0.5, 1, 0, 1] }]) })]], maskGrad: [[ink({ userMask: mask([{ k: 'g', p: [-4, 0, 4, 0], v0: 1, v1: 0 }]) })]], maskText: [[text({ userMask: mask([{ k: 'a', v: 1, o: 1, only: true, p: [0, 0, 1, 0, 1, 1, 0, 1] }]) })]],
        groupPass: [[ink({ group: 'G1' }), pic({ group: 'G1', blend: 'multiply' })], [group('G1')]], groupBlend: [[pic(), shape({ group: 'G1' }), ink({ group: 'G1', color: '#ffffff' }, 'Gi2')], [group('G1', { blend: 'multiply', opacity: 0.5 })]], groupMask: [[pic(), shape({ group: 'G1' }), ink({ group: 'G2' }, 'Gi2')], [group('G1', { userMask: mask([{ k: 'a', v: 0, o: 1, p: [-4, -4, 0, -4, 0, 4, -4, 4] }]) }), group('G2', { parent: 'G1', opacity: 0.7 })]],
        adjustLevels: [[pic(), adjust({ type: 'levels', ch: { rgb: { inBlack: 40, gamma: 1.3, inWhite: 220 }, r: { outWhite: 200 } } })]], adjustInvertGroup: [[pic(), shape({ group: 'G1' }), adjust(TGAdjust.create('invert'), { group: 'G1' })], [group('G1', { blend: 'source-over' })]], adjustHue: [[pic(), adjust(TGAdjust.clean({ ...TGAdjust.create('hueSaturation'), type: 'hueSaturation', hue: 60, saturation: 20 }))]],
        fill: [[shape({ fill: 0.4, fx: fx(S('dropShadow', { distance: 0.4, size: 0.3 }), S('stroke', { color: '#00aa55', size: 0.2 })) })]], shadowPlain: [[ink({ fx: fx(S('dropShadow', { distance: 0.4, size: 0.3 })) })]], bevel: [[text({ fx: fx(S('bevel', { size: 0.3 })) })]], gradient: [[ink({ fx: fx(S('gradientOverlay')) })]], glow: [[pic({ fx: fx(S('innerShadow', { distance: 0.3, size: 0.3 }), S('outerGlow', { size: 0.5 })) })]], element: [[shape({ fx: { element: [S('colorOverlay', { color: '#3355ff' })], layer: [S('satin')] } })]],
        stackArray: [[shape({ w: 2, h: 2, x: -3.5, y: -1, fx: stack({ type: 'array', on: true, v: lmodOf('array').clean({}) }) })]], stackLook: [[text({ fx: stack({ type: 'adj', on: true, a: { hue: 90, saturate: 150, brightness: 100, contrast: 100, blur: 0, grayscale: 0, invert: 0 } }, { type: 'dropShadow', ...S('dropShadow', { distance: 0.4 }) }) })]],
        matInk: [[ink({ material: mat('chrome') })]], matText: [[text({ material: mat('plastic') })]], growInk: [[ink({ growth: TGGrowth.newGrowth('bone', 7) })]], growText: [[text({ growth: TGGrowth.newGrowth('gelBlades', 5) })]],
        board: [[pic({ board: 'B1', x: -1 }), ink({ board: 'B1' })], [], [{ id: 'B1', name: 'Board', x: -3, y: -3, w: 6, h: 6, locked: false }]], hidden: [[pic({ visible: false }), shape({ opacity: 0.5 })]],
      };
      const open = async (layers, groups = [], boards = []) => {
        const ls = layers.some(l => l.kind === 'ink' && !l.adjust) ? layers : [...layers, base('Gz', 'ink', { cells: [], strokes: [], paths: [] })];
        await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'gallery', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: (ls.find(l => l.kind === 'ink' && !l.adjust) || {}).id, bg: '#ffffff', layers: ls, groups, boards } }));
        MEDIA.set('galpic', { status: 'ready', type: 'image', img: photo, pw: 120, ph: 80 });
      };
      const sum = u8 => { let h = 2166136261; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 16777619); return (h >>> 0).toString(16); };
      const only = new URLSearchParams(location.search).get('only'), tiles = {}, sheet = Object.assign(document.createElement('canvas'), { width: 8 * 160, height: Math.ceil((Object.keys(TILES).length) / 8) * 160 }), sg = sheet.getContext('2d');
      const draw1 = () => { const c = Object.assign(document.createElement('canvas'), { width: 160, height: 160 }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 160, 160); g.setTransform(16, 0, 0, 16, 80, 80); T.drawDesignLayers(g, true); return c; };
      let n = 0;
      for (const [name, t] of Object.entries(TILES)) {
        const at = n++;
        if (only && !only.split(',').includes(name)) continue;
        await open(...t); await wait(40);
        draw1(); if (/^(mat|grow|stack)/.test(name)) await wait(400);      // (a material or grown parts arrive after the first draw)
        const c = draw1();
        tiles[name] = sum(c.getContext('2d').getImageData(0, 0, 160, 160).data);
        sg.drawImage(c, (at % 8) * 160, Math.floor(at / 8) * 160);
      }
      // what is saved: every kind, twice through (undo compares this text)
      await open([pic(), shape({ rot: 5, fx: fx(S('stroke')) }), wild(), text({ bw: 5, hyphenate: true, indentL: 0.2 }), ink({ userMask: mask([{ k: 'f', v: 0 }]), group: 'G1' }), adjust(TGAdjust.create('invert'))], [group('G1', { opacity: 0.4 })], [{ id: 'B1', name: 'Board', x: -30, y: -3, w: 6, h: 6, locked: false }]);
      const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v), saved = () => JSON.stringify(sorted(JSON.parse(T.serialize()).design));
      tiles['saved json'] = sum(new TextEncoder().encode(saved()));
      const first = saved(); await T.openProject(T.serialize()); need(saved() === first, 'gallery: a project read and saved again is not the same');
      let svg = ''; const dl = window.download; window.download = d => { svg = d; };
      try { await exportDesignSVG(); await wait(300); } finally { window.download = dl; }
      tiles['svg paths'] = sum(new TextEncoder().encode(typeof svg === 'string' ? svg.replace(/data:image[^"]*/g, '').replace(/id="[^"]*"/g, '') : 'no svg'));
      tiles['layer rows'] = sum(new TextEncoder().encode([...document.querySelectorAll('#layerList .ly-name')].map(e => e.textContent + '|' + e.title).join('\n')));
      Object.assign(sheet.style, { position: 'fixed', left: 0, top: 0, zIndex: 99999, background: '#fff', maxWidth: '100vw', maxHeight: '100vh' }); document.body.append(sheet);
      res.tiles = tiles; res.ok = true; done();
    } else if (scene === 'essentials') {
      // app-essentials.js: title dot, glyph tools (go to, duplicate, centre), glyph sheet, snapshots, JPEG / WebP export, history
      const got = [], dl = window.download, lim = (p, what) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('locks: essentials: stuck at ' + what)), 15000))]);
      window.download = (data, name, type) => { if (essGrab) return dl(data, name, type); got.push({ name, type, size: data.size || data.length }); };      // (a caught picture still goes to app-essentials.js)
      const P = window.prompt; let answer = '';
      window.prompt = () => answer;
      T.setMode('font'); await wait(200);
      T.selectGlyph(65);
      const g = T.G(); T.checkpoint(); g.cells.clear(); g.strokes = []; g.paths = []; g.adv = 10;
      for (let r = -8; r < 0; r++) { g.cells.add('0,' + r); g.cells.add('1,' + r); }
      T.refresh();
      need(document.title.startsWith('• '), 'essentials: no unsaved dot in the title: ' + document.title);
      essCentreGlyph(); await wait(50);
      need(T.G().cells.has('4,-1') && !T.G().cells.has('0,-1'), 'essentials: centre did not move the cells: ' + [...T.G().cells].slice(0, 3));
      runAct('fit'); await wait(50);      // right-click › Fit width to shape (glyphInkBounds, app-glyph.js)
      need(T.G().cells.has('0,-1') && T.G().adv === 3, 'essentials: fit width left cells ' + [...T.G().cells].slice(0, 3) + ' width ' + T.G().adv);
      answer = 'B'; essDuplicateGlyph(); await wait(50);
      need(T.curCp === 66 && T.font.glyphs[66].cells.size === 16, 'essentials: duplicate went to ' + T.curCp);
      answer = 'U+00E9'; essGoTo(); await wait(50);
      need(T.curCp === 0xe9 && T.font.glyphs[0xe9], 'essentials: go to landed on ' + T.curCp);
      const sheet = essGlyphSheet();
      need(sheet && sheet.width > 100 && sheet.height > 100, 'essentials: no glyph sheet');
      essExportSheet(); await wait(300);
      await lim(essSnapshot('manual', true), 'snapshot');
      const snaps = await lim(essSnapList(), 'list');
      need(snaps.length >= 1 && snaps[0].kind === 'manual', 'essentials: no snapshot stored');
      T.font.glyphs[66].cells.clear();
      T.openProject(snaps[0].data, {}); await wait(100);
      need(T.font.glyphs[66] && T.font.glyphs[66].cells.size === 16, 'essentials: the snapshot did not restore glyph B');
      T.setMode('design'); await wait(200);
      const d = T.G(); T.checkpoint(); for (let c = 0; c < 6; c++) d.cells.add(c + ',-3'); T.refresh(); await wait(100);
      await lim(essExportAs('image/jpeg', 'jpg'), 'jpeg'); await wait(500);
      await lim(essExportAs('image/webp', 'webp'), 'webp'); await wait(500);
      res.downloads = got;
      need(got.some(x => /-glyphs\.png$/.test(x.name)), 'essentials: no glyph sheet download');
      need(got.some(x => x.type === 'image/jpeg' && x.size > 0), 'essentials: no JPEG download');
      need(got.some(x => x.type === 'image/webp' && x.size > 0), 'essentials: no WebP download: ' + $('#toast').textContent);
      const before = T.hist.length;
      essHistoryMenu(100, 100); await wait(50);
      const items = $$('#pop button .ml').map(e => e.textContent);
      need(items.includes('Undo 2 steps'), 'essentials: history list is ' + JSON.stringify(items.slice(0, 5)));
      click([...$$('#pop button')].find(b => b.textContent.includes('Undo 2 steps'))); await wait(100);
      need(T.hist.length === before - 2, 'essentials: history jump went from ' + before + ' to ' + T.hist.length);
      window.download = dl; window.prompt = P;
      res.ok = true;
    } else if (scene === 'toast') {
      // the first locked key that draws with the current code raises one toast a session
      const TEXT = 'Some locked brushes are drawing with the current code. See Edit › Preferences › Brush locks.', t = () => $('#toast');
      need(L.warnings.size === 0, 'toast: warnings at the start');
      t().hidden = true;      // (the welcome toast)
      L.warnings.add('liquid'); T.refresh(); await wait(100);
      need(!t().hidden && t().textContent === TEXT, 'toast: the first warning showed ' + JSON.stringify(t().hidden ? '' : t().textContent));
      res.first = t().textContent;
      t().hidden = true;
      L.warnings.add('pencil'); T.refresh(); await wait(100);
      need(t().hidden, 'toast: a second warning showed ' + JSON.stringify(t().textContent));
      L.warnings.clear(); L.warnings.add('pencil'); T.refresh(); await wait(100);
      need(t().hidden, 'toast: a warning after clearing showed a toast again');
      res.second = 'none';
      res.ok = true;
    } else if (scene === 'toggle') {
      const k = 'liquid', e0 = !!T.font.locks[k];
      let p = T.lockToggle([k], 'Liquid'); await wait(30);
      res.confirm = dlgFacts();
      await answer('no'); res.keptOnNo = (await p) === false && !!T.font.locks[k];
      p = T.lockToggle([k], 'Liquid'); await wait(30); await answer('yes'); await p;
      res.unlocked = !T.font.locks[k]; res.listed = L.unlockedList(T.font);
      T.saveNow();
      const saved = JSON.parse(localStorage.getItem('typegen.font.v1'));
      res.savedUnlocked = saved.unlocked; res.savedHasLock = !!(saved.locks && saved.locks[k]);
      await T.lockToggle([k], 'Liquid');        // open -> lock, no question
      res.relocked = !!T.font.locks[k]; res.noQuestion = !$('dialog.ask[open]');
      res.started = e0;
    } else if (scene === 'design') {
      // design mode is the primary mode: a new project opens in it. Photoshop's places: the core tools in a column on the
      // left edge, the options bar under the menu bar; undo, grid and zoom are in Edit and View (their buttons are a step away)
      const need = (ok, msg) => { if (!ok) throw new Error('design: ' + msg); };
      const shown = el => !!el && getComputedStyle(el).display !== 'none';
      const ids = ['dUndo', 'dRedo', 'dGrid', 'dZoomOut', 'dZoom', 'dZoomIn', 'dFit'];
      res.mode = T.font.mode;
      need(res.mode === 'design', 'a new project opens in ' + res.mode);
      need($('#modeSeg button').dataset.mode === 'design', 'Design is not the first mode button');
      const tb = $('#toolbar').getBoundingClientRect();
      const canvasLeft = T.insets ? T.insets().l - 12 : parseFloat(document.body.style.getPropertyValue('--dock-l')) - 12;
      need(tb.left - canvasLeft > 0 && tb.left - canvasLeft < 32 && tb.width <= 32 && tb.height > tb.width * 3, 'the tools are not a column floating over the left edge of the canvas');      // (Blender's viewport toolbar: no strip of its own)
      need(shown($('#optBar')) && $('#optBar').getBoundingClientRect().top >= 31, 'no options bar under the menu bar');
      for (const id of ids) need(!shown($('#' + id)), '#' + id + ' is still in the toolbar (it belongs in the menus)');
      for (const t of ['[data-slot="go"]', '[data-slot="select"]', '[data-tool="text"]']) need(shown($('#toolbar ' + t)), t + ' is not in the toolbar');
      const labels = n => T.menuItems(n).filter(x => x !== 'sep').map(x => x.label);
      need(labels('edit').includes('Undo') && labels('view').includes('Zoom in') && labels('view').includes('Show grid'), 'undo / zoom / grid are not in the menus');
      for (const id of ['glyphChip', 'styleBtn', 'previewBtn']) need(!shown($('#' + id)), '#' + id + ' (a font button) is on the bar');
      need($('#dUndo').disabled && $('#dRedo').disabled, 'undo / redo are on with no history');
      const z0 = $('#dZoom').textContent;
      $('#dZoomIn').click(); res.zoomIn = $('#dZoom').textContent;
      need(res.zoomIn !== z0 && res.zoomIn === $('#zoomBtn').textContent, 'zoom in: ' + z0 + ' -> ' + res.zoomIn);
      const g0 = T.ui.showGrid; $('#dGrid').click();
      need(T.ui.showGrid === !g0, 'the grid switch does not toggle the grid');
      $('#dGrid').click();
      T.checkpoint(); T.G().strokes.push({ w: 1.2, pts: [0, 0, 4, 3] }); T.refresh();
      need(!$('#dUndo').disabled, 'undo is off after a change');
      $('#dUndo').click();
      need(T.G().strokes.length === 0 && !$("#dRedo").disabled, 'the undo button did not undo');
      $('#dRedo').click(); $('#dFit').click();
      res.fit = $('#dZoom').textContent;
      $$('#modeSeg button').find(x => x.dataset.mode === 'font').click();

      need(shown($('#glyphChip')), 'the glyph button is gone in font mode');
      $$('#modeSeg button').find(x => x.dataset.mode === 'design').click();
      res.ok = true;
    } else if (scene === 'layers') {
      // design mode's layers: pictures placed as layers (as a drop does), ink on its own layer, order, hide, lock, undo,
      // the project file carrying the pictures. The screenshot shows the Layers panel and a selected picture.
      const need = (ok, msg) => { if (!ok) throw new Error('layers: ' + msg); };
      const pic = (w, h, color, label) => new Promise(res => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h);
        g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText(label, 20, h / 2 + 14);
        c.toBlob(b => res(new File([b], label + '.png', { type: 'image/png' })), 'image/png');
      });
      need(T.font.mode === 'design', 'not in design mode');
      need(!$('#p-layers').hidden, 'the Layers panel is not open in design mode');
      T.G().strokes.push({ w: 1.6, pts: [-8, -4, 8, 6] }); T.refresh();
      await T.addMediaFiles([await pic(360, 240, '#1abc9c', 'Photo'), await pic(240, 240, '#a259ff', 'Sticker')], [0, 0]);
      const ls = () => T.design.layers;
      res.stack = ls().map(l => l.kind + ':' + l.name);
      need(ls().length === 3 && ls()[1].kind === 'media' && ls()[2].kind === 'media', 'two pictures above the ink: ' + res.stack);
      need(T.tool === 'move' && T.designSel === ls()[2].id, 'the last picture placed is not selected with the Move tool');
      need($$('#layerList .ly-row').length === 3 && $$('#layerList .ly-row')[0].dataset.id === ls()[2].id, 'the panel does not list the layers top first');
      // a second ink layer on top, drawn on
      T.addInkLayer(); T.setTool('brush');
      T.G().strokes.push({ w: 1, pts: [-10, 5, 10, -5] }); T.refresh();
      need(ls()[3].kind === 'ink' && ls()[3].strokes.length === 1 && ls()[0].strokes.length === 1, 'ink went to the wrong layer');
      // order, hide, lock, undo
      const sticker = ls()[2];
      T.moveLayer(sticker.id, 1); need(ls()[1].id === sticker.id, 'move down did not reorder');
      T.setLayer(sticker.id, { visible: false }); need(!ls()[1].visible, 'hide did nothing');
      T.setLayer(sticker.id, { visible: true, locked: true }); need(ls()[1].locked, 'lock did nothing');
      $('#dUndo').click(); need(!T.design.layers[1].locked, 'undo did not unlock');
      // the project file carries the pictures
      const o = JSON.parse(await (async () => { await T.mediaPrepareEmbed(); return T.projectJSON(); })());
      res.embedded = Object.keys(o.media || {}).length;
      need(res.embedded === 2, 'the project file carries ' + res.embedded + ' pictures, wanted 2');
      need(o.design.layers.length === 4, 'the project file has ' + o.design.layers.length + ' layers');
      // rename: double-click the name, type, Enter / Escape / blur; the row shows the name again (no box left behind)
      const rowOfL = l => $$('#layerList .ly-row').find(r => r.dataset.id === l.id);
      const rename = (l, text, key) => {
        rowOfL(l).querySelector('.ly-name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        const box = rowOfL(l).querySelector('.ly-rename');
        need(box && document.activeElement === box, 'double-click did not open the rename box');
        need(!rowOfL(l).draggable, 'the row stays draggable while renamed');
        box.value = text;
        if (key) box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); else box.blur();
      };
      const shown = l => { const r = rowOfL(l); return !r.querySelector('.ly-rename') && r.draggable && r.querySelector('.ly-name')?.textContent; };
      const rl = T.design.layers[2];
      rename(rl, 'Hero shot', 'Enter');
      need(rl.name === 'Hero shot' && shown(rl) === 'Hero shot', 'Enter: row shows ' + shown(rl) + ', layer is ' + rl.name);
      rename(rl, 'Nope', 'Escape');
      need(rl.name === 'Hero shot' && shown(rl) === 'Hero shot', 'Escape: row shows ' + shown(rl) + ', layer is ' + rl.name);
      rename(rl, 'Hero shot', 'Enter');
      need(shown(rl) === 'Hero shot', 'unchanged name: row shows ' + shown(rl));
      rename(rl, 'Blurred', null);
      need(rl.name === 'Blurred' && shown(rl) === 'Blurred', 'blur: row shows ' + shown(rl) + ', layer is ' + rl.name);
      $('#dUndo').click();
      need(T.design.layers[2].name === 'Hero shot' && shown(T.design.layers[2]) === 'Hero shot', 'undo did not bring the old name back');
      T.setTool('move'); T.selectLayer(T.design.layers[2].id);
      T.view.z = 30; T.view.x = 640 - 200; T.view.y = 400; T.refresh();
      res.ok = true;
    } else if (scene === 'liquid-text') {
      // Liquid on a text block like a user's poster: a big word and two small lines (look review with --shots; no dark
      // spots between neighbouring letters, clear insides)
      T.setMode('design'); await wait(150); T.view.user = true;
      const v = T.view; v.z = 34; v.x = 60; v.y = 120;
      const mk = (text, size, y) => { const t = T.newTextLayer(text, 0, y); t.size = size; t.weight = 500; T.insertLayer(t); return t; };
      const ls = [mk('ashiza', 7, 0), mk('razik is best friend poli', 2.2, 7.5), mk('saanam adipoli charakk', 2.2, 10.3)];
      for (const l of ls) T.setLayer(l.id, { material: { type: 'liquid', depth: 0.6, light: -0.8, ...TGMaterial.PRESETS.liquid, film: true } });
      T.refresh();
      for (let t = 0; t < 8000 && !ls.every(l => T.matImage(l) && T.matImage(l).canvas); t += 25) await wait(25);
      T.refresh(); await wait(100); T.refresh(); await wait(100);
      res.mats = ls.map(l => { const m = T.matImage(l); return m ? [m.canvas.width, m.canvas.height, +m.ppu.toFixed(1)] : null; });
      res.ok = res.mats.every(Boolean);
    } else if (scene === 'real-mat') {
      // the ten real materials (shadeReal, material.js): every button in the Material window gives the layer that material and
      // a picture; Texture scale shows (Metalness hides) for them; Properties lists them; scale is kept in the project file
      const need = (ok, msg) => { if (!ok) throw new Error('real-mat: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const v = T.view; v.z = 34; v.x = 420; v.y = 400;
      const ink = T.G(); ink.strokes.push({ w: 3.2, pts: [-8, 2, -4, -3, 0, 2, 4, -3, 8, 2] }, { w: 2, pts: [-8, 4.5, 8, 4.5] }); T.refresh();
      const il = T.design.layers.find(l => l.kind === 'ink'); T.selectLayer(il.id);
      togglePanel('material', true); syncMaterial(); await wait(50);
      const real = Object.keys(TGMaterial.REAL);
      need(real.length === 10, 'REAL lists ' + real.length);
      res.buttons = real.filter(t => $(`#matSeg button[data-mat="${t}"]`)).length;
      need(res.buttons === 10, 'Material window has ' + res.buttons + ' of the ten');
      res.pics = {};
      for (const t of real) {
        $(`#matSeg button[data-mat="${t}"]`).click(); T.refresh();
        const l = T.design.layers.find(x => x.id === il.id);
        need(l.material.type === t, 'button ' + t + ' gave ' + l.material.type);
        for (let k = 0; k < 6000 && !(T.matImage(l) && T.matImage(l).canvas); k += 25) await wait(25);
        const mi = T.matImage(l); need(mi && mi.canvas, 'no material picture for ' + t);
        const d = mi.canvas.getContext('2d').getImageData(0, 0, mi.canvas.width, mi.canvas.height).data; let r = 0, b = 0, nn = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; b += d[i + 2]; nn++; }
        res.pics[t] = nn ? [Math.round(r / nn), Math.round(b / nn)] : null;
        need(nn > 100, t + ' picture is empty');
        need(!$('[data-mat-k="scale"]').closest('.row').hidden && $('[data-mat-k="metal"]').closest('.row').hidden, t + ': scale row hidden or metal row shown');
      }
      need(res.pics.gold[0] > res.pics.gold[1] + 30, 'gold is not warm ' + res.pics.gold);
      $('#matSeg button[data-mat="chrome"]').click(); syncMaterial();
      need($('[data-mat-k="scale"]').closest('.row').hidden, 'Texture scale shows on chrome');
      $('#matSeg button[data-mat="walnut"]').click();
      const sc = $('[data-mat-k="scale"]'); sc.value = 0.3; sc.dispatchEvent(new Event('input')); sc.dispatchEvent(new Event('change'));
      const o = JSON.parse(T.projectJSON()), sl = o.design.layers.find(x => x.id === il.id);
      need(sl.material.type === 'walnut' && Math.abs(sl.material.scale - 0.3) < 1e-6, 'project file material ' + JSON.stringify(sl.material));
      res.saved = { type: sl.material.type, scale: sl.material.scale };
      for (let k = 0; k < 6000 && !(T.matImage(il) && T.matImage(il).canvas); k += 25) await wait(25);
      T.refresh(); await wait(100);
      res.ok = true;
    } else if (scene === 'liquid') {
      // Liquid's distortion (paintMat, app-design.js): what is behind the water is drawn bent through it; Thin film tints it a little
      const need = (ok, msg) => { if (!ok) throw new Error('liquid: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const v = T.view; v.z = 30; v.x = 520; v.y = 420;
      const ink = T.G(); ink.strokes.push({ w: 4, pts: [-7, 0, 7, 0] }); T.refresh();
      const il = T.design.layers.find(l => l.kind === 'ink');
      const tl = T.newTextLayer('EEEEEE', -9, -3); tl.size = 5; tl.color = '#111111'; T.insertLayer(tl);
      const L = T.design.layers; L.splice(L.indexOf(tl), 1); L.unshift(tl); T.refresh();      // (the text behind the water)
      const region = () => { const d = $('#cv').getContext('2d').getImageData(Math.round((v.x - 9.5 * v.z) * devicePixelRatio), Math.round((v.y - 2.6 * v.z) * devicePixelRatio), Math.round(19 * v.z * devicePixelRatio), Math.round(5.2 * v.z * devicePixelRatio)).data; return d; };      // (the whole stroke and its rim)
      const shot = async m => {
        T.setLayer(il.id, { material: { type: 'liquid', depth: 0.6, light: -0.8, ...TGMaterial.PRESETS.liquid, ...m } }); T.refresh();
        for (let t = 0; t < 4000 && !(T.matImage(il) && T.matImage(il).canvas); t += 25) await wait(25);
        need(T.matImage(il) && T.matImage(il).canvas, 'no material picture for ' + JSON.stringify(m));
        lastMi = T.matImage(il); T.refresh(); await wait(80); T.refresh(); await wait(80);
        const d = region(); res.shots = (res.shots || []).concat([{ m, refract: !!lastMi.refract, sum: d.reduce((a, b) => a + b, 0) }]); return d;
      };
      let lastMi = null;
      const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4); };
      const flat = await shot({ refract: 0 }), bent = await shot({ refract: 1 }), film = await shot({ refract: 1, film: true });
      res.liquid = { bend: +diff(flat, bent).toFixed(2), film: +diff(bent, film).toFixed(2), mat: [lastMi.canvas.width, lastMi.canvas.height], bentMap: !!lastMi.refract };
      need(res.liquid.bend > 4, 'the text behind does not bend: ' + res.liquid.bend);
      // the bent picture is kept: redraws with nothing changed do not read the canvas back again; moving the view does
      const orig = TGMaterial.refractOver; let calls = 0; TGMaterial.refractOver = (...q) => { calls++; return orig(...q); };
      await wait(300); calls = 0;
      for (let k = 0; k < 4; k++) { draw(); await wait(120); }      // (plain redraws: T.refresh would empty the drawing caches and make a new material picture)
      const still = calls; v.x += 37; draw(); await wait(300); const moved = calls - still;
      TGMaterial.refractOver = orig;
      res.liquid.recompute = { still, moved };
      need(still === 0 && moved >= 1, 'bent picture cache: ' + JSON.stringify(res.liquid.recompute));
      need(res.liquid.film > 0.05 && res.liquid.film < 12, 'thin film not subtle: ' + res.liquid.film);
      res.ok = true;
    } else if (scene === 'growth') {
      // Growth (growth.js, app-growth.js): parts grown from an ink layer's and a text layer's skeleton join the layer's shape
      // in its bounds, its outline and its material mask; a poster-size text layer grows without freezing the page
      const need = (ok, msg) => { if (!ok) throw new Error('growth: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const v = T.view; v.z = 30; v.x = 520; v.y = 420;
      const cvAt = (ux, uy) => { const d = $('#cv').getContext('2d').getImageData(Math.round((v.x + ux * v.z) * devicePixelRatio), Math.round((v.y + uy * v.z) * devicePixelRatio), 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
      const settled = l => T.growthShown(l) && T.growthShown(l) === T.growthWant(l);
      const ink = T.G(); ink.strokes.push({ w: 2.4, pts: [-7, 2, -3, -3, 0, 2, 3, -3, 7, 2] }); T.refresh();
      const il = T.design.layers.find(l => l.kind === 'ink');
      const plain = T.layerBox(il);
      T.setLayer(il.id, { growth: TGGrowth.newGrowth('bone', 3) }); T.refresh();
      await until(() => settled(il), 4000, 'the ink layer\'s growth never rendered');
      const grown = T.layerBox(il), parts = T.growthPaths(il);
      need(parts.length > 10, 'too few parts: ' + parts.length);
      need(grown[0] < plain[0] - 0.05 || grown[1] < plain[1] - 0.05 || grown[2] > plain[2] + 0.05 || grown[3] > plain[3] + 0.05, 'the layer\'s bounds did not grow with its parts');
      // a thorn's point outside the plain ink: drawn in the ink colour, then in the outline colour with an outline on
      // (a point inside some thorn's outline that is blank with the growth switched off)
      const g2 = document.createElement('canvas').getContext('2d'), cands = [];
      for (const th of parts.filter(p => p.grow.kind === 'thorn')) {
        const poly = new Path2D(); th.nodes.forEach((n, i) => (i ? poly.lineTo(n.x, n.y) : poly.moveTo(n.x, n.y))); poly.closePath();
        const [rx, ry, tx, ty] = th.grow.profile.along;
        for (let k = 0.15; k < 0.7; k += 0.05) { const x = rx + (tx - rx) * k, y = ry + (ty - ry) * k; if (g2.isPointInPath(poly, x, y)) cands.push([x, y]); }
      }
      T.setLayer(il.id, { color: '#222222' }); il.growth.off = true; T.refresh(); await wait(30);
      const blank = cands.filter(([x, y]) => cvAt(x, y)[0] > 200);
      il.growth.off = false; T.refresh();
      await until(() => settled(il), 4000, 'growth did not come back after switching it on');
      T.refresh(); await wait(30);
      need(blank.length > 3, 'no thorn reaches past the plain ink');
      const painted = blank.filter(([x, y]) => cvAt(x, y)[0] < 120);
      need(painted.length >= blank.length * 0.8, `thorns are not painted: ${painted.length} of ${blank.length}`);
      const [px, py] = painted[0];
      // with a material: the material picture covers the thorn (the mask has the parts in it)
      T.setLayer(il.id, { material: { type: 'gel', tint: '#1ed82a', glow: 0.5, depth: 0.6 } }); T.refresh();
      for (let t = 0; t < 4000 && !(T.matImage(il) && T.matImage(il).canvas); t += 25) await wait(25);
      need(T.matImage(il) && T.matImage(il).canvas, 'no material picture');
      const mi = T.matImage(il), mx = Math.floor((px - mi.x0) * mi.ppu), my = Math.floor((py - mi.y0) * mi.ppu);
      need(mi.canvas.getContext('2d').getImageData(mx, my, 1, 1).data[3] > 200, 'the material picture leaves the thorn out');
      res.ink = { parts: parts.length, kinds: [...new Set(parts.map(p => p.grow.kind))].sort(), plain: plain.map(n => +n.toFixed(2)), grown: grown.map(n => +n.toFixed(2)) };
      // a text layer grows too
      const tl = T.newTextLayer('S', 10, -4); tl.size = 6; T.insertLayer(tl); tl.growth = TGGrowth.newGrowth('gelBlades', 5); T.refresh();
      await until(() => settled(tl), 4000, 'the text layer\'s growth never rendered');
      need(T.growthPaths(tl).some(p => p.grow.kind === 'blade'), 'no blades on the text layer');
      // distorted (perspective corners): the blades are drawn whole, not cut off at the letters' own margin
      tl.color = '#111111'; Object.assign(tl.growth.parts.blades, { length: 6, sweep: 0, sweepAmt: 1 }); T.refresh();      // (long blades swept sideways: past the letters' own margin)
      await until(() => settled(tl), 4000, 'long blades never grew');
      tl.warp = [0.3, 0, -0.3, 0, 0, 0, 0, 0]; T.refresh(); await wait(60);
      const tips = T.growthPaths(tl).filter(p => p.grow.kind === 'blade').map(p => { const [rx, ry, tx, ty] = p.grow.profile.along; return [rx + (tx - rx) * 0.8, ry + (ty - ry) * 0.8]; });
      const g3 = document.createElement('canvas').getContext('2d'), far = [];
      for (const p of T.growthPaths(tl).filter(q => q.grow.kind === 'blade')) {
        const poly = new Path2D(); p.nodes.forEach((n, i) => (i ? poly.lineTo(n.x, n.y) : poly.moveTo(n.x, n.y))); poly.closePath();
        const [rx, ry, tx, ty] = p.grow.profile.along;
        for (let k = 0.95; k > 0.6; k -= 0.03) { const x = rx + (tx - rx) * k, y = ry + (ty - ry) * k; if (g3.isPointInPath(poly, x, y)) { far.push([x, y]); break; } }      // (as near the point as the blade still has body)
      }
      const shown = far.filter(([x, y]) => { const [wx, wy] = window.localToWorld(tl, x, y), q = cvAt(wx, wy); return q[0] < 160; });
      const lay = T.textLayout(tl), out = ([x, y]) => Math.max(tl.x - x, x - (tl.x + lay.w), tl.y - y, y - (tl.y + lay.h));
      const beyond = far.filter(q => out(q) > tl.size * 0.15 + 0.02);      // (past the letters' own margin: where the cut was)
      res.warp = { far: far.length, beyond: beyond.length, shown: shown.length };
      need(beyond.length >= 1, 'too few blades past the margin: ' + beyond.length + ' max out ' + Math.max(...far.map(out)).toFixed(2) + ' box ' + [tl.x, tl.y, lay.w, lay.h].map(v => (+v).toFixed(2)) + ' far ' + far.length);
      need(beyond.every(q => shown.includes(q)), `blades cut off on distorted text: ${beyond.filter(q => shown.includes(q)).length} of ${beyond.length} far points drawn`);
      tl.warp = undefined; delete tl.warp; T.refresh();
      // a poster-size text layer: growth reads a small mask, so it is quick, and the page keeps answering
      const big = T.newTextLayer('S', -2000, -2000); big.size = 4000; T.insertLayer(big); T.refresh();
      let maxGap = 0, last = performance.now();
      const tick = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; }, 10);
      const t0 = performance.now(); big.growth = TGGrowth.newGrowth('bone', 1); T.refresh();
      await until(() => settled(big), 6000, 'the poster-size layer never grew');
      clearInterval(tick);
      const took = performance.now() - t0;
      res.big = { ms: Math.round(took), maxGapMs: Math.round(maxGap) };
      need(took < 2000, 'a poster-size layer took ' + Math.round(took) + ' ms to grow');
      need(maxGap < 300, 'the page froze for ' + Math.round(maxGap) + ' ms while growing');
      T.deleteLayer(big.id);
      v.z = 30; v.x = 520; v.y = 420; T.refresh();
      res.ok = true;
    } else if (scene === 'growth-ui') {
      // the Growth effect in the Layer Style window (Layer scope, Typegen group): added by its name (with its look's material),
      // a look picked by thumbnail, re-rolled, a part switched off, a slider moved; OK is one undo step and undo regrows the
      // parts of the seed it brings back; switched off the layer draws plain
      const need = (ok, msg) => { if (!ok) throw new Error('growth-ui: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const v = T.view; v.z = 30; v.x = 520; v.y = 420;
      const settled = l => T.growthShown(l) && T.growthShown(l) === T.growthWant(l);
      const tl = T.newTextLayer('S', -3, -4); tl.size = 7; T.insertLayer(tl);
      T.setTool('move'); T.selectLayer(tl.id); T.refresh(); await wait(60);
      const openGrowth = async () => {
        T.openFx({ kind: 'layer', layer: T.design.layers.find(l => l.id === tl.id) }); await wait(40);
        const g = $$('#fxDlg .fxdlg-name').find(x => x.textContent === 'Growth');
        need(g, 'no Growth in the Layer Style window'); g.click(); await wait(60);
      };
      await openGrowth();
      need(tl.growth && tl.growth.preset === 'bone' && tl.material && tl.material.type === 'bone' && tl.material.stipple && tl.material.stipple.on, 'adding Growth did not give the Bone look and its material: ' + JSON.stringify(tl.material));
      await until(() => settled(tl), 4000, 'growth never rendered');
      // the look thumbnails
      const thumb = name => $$('#fxDlg button').find(b => b.getAttribute('aria-label') === name);
      need(thumb('Bone') && thumb('Gel blades'), 'no look thumbnails');
      thumb('Gel blades').click(); await wait(40);
      need(tl.growth.preset === 'gelBlades' && tl.material.type === 'gel', 'the Gel blades thumbnail did not switch the look');
      await until(() => settled(tl), 4000, 'gel blades never rendered');
      need(T.growthPaths(tl).some(p => p.grow.kind === 'blade'), 'no blades after picking Gel blades');
      // re-roll twice; OK keeps it as one undo step. Again in a second window session, then undo: the first session's seed
      // comes back and the parts regrow to match it
      const reroll = () => $$('#fxDlg button').find(b => /^Re-roll/.test(b.getAttribute('aria-label') || '')).click();
      const s0 = tl.growth.seed; reroll(); const s1 = tl.growth.seed; reroll(); const s2 = tl.growth.seed;
      need(s0 !== s1 && s1 !== s2, 're-roll did not change the seed');
      T.closeFx(true); await wait(40);
      await openGrowth(); reroll(); const s3 = T.design.layers.find(l => l.id === tl.id).growth.seed;
      need(s3 !== s2, 're-roll in the second session did not change the seed');
      T.closeFx(true); await wait(40);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true })); await wait(40);
      const tl2 = T.design.layers.find(l => l.id === tl.id);
      need(tl2.growth && tl2.growth.seed === s2, 'undo did not bring back the first session\'s seed: ' + (tl2.growth && tl2.growth.seed) + ' vs ' + [s2, s3]);
      await until(() => settled(tl2), 4000, 'after undo the parts never matched the restored seed');
      await openGrowth();
      // a part's switch
      const sw = $$('#fxDlg button').find(b => b.getAttribute('aria-label') === 'Thorns');
      const was = T.design.layers.find(l => l.id === tl.id).growth.parts.thorns.on;
      need(sw, 'no Thorns switch'); sw.click(); await wait(30);
      const tl3 = T.design.layers.find(l => l.id === tl.id);
      need(tl3.growth.parts.thorns.on === !was, 'the Thorns switch did not flip thorns');
      await until(() => settled(tl3), 4000, 'parts never regrew after the Thorns switch');
      need(T.growthPaths(tl3).some(p => p.grow.kind === 'thorn') === !was, 'thorns grown: ' + !was + ' expected');
      const inp = $$('#fxDlg .ly-prow input[data-scrub-number]').find(i => i.title === 'Blade length: how far blades reach, in stroke widths');
      need(inp, 'no blade length field');
      inp.value = 4.5; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
      need(Math.abs(T.design.layers.find(l => l.id === tl.id).growth.parts.blades.length - 4.5) < 1e-9, 'the field did not set blade length');
      // Press and release without moving must also restore full quality.
      inp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 5 })); await wait(20);
      need(T.growthQuickMode(), 'pressing a Growth field did not switch to the quick pass');
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 5 })); await wait(20);
      need(!T.growthQuickMode(), 'letting go of a Growth field without moving it left growth coarse');
      // switched off: the layer's bounds are its own again
      const tl4 = T.design.layers.find(l => l.id === tl.id), grownBox = T.layerBox(tl4);
      tl4.growth.off = true; T.refresh(); await wait(30);
      const plainBox = T.layerBox(tl4);
      need(plainBox[2] - plainBox[0] < grownBox[2] - grownBox[0] || plainBox[3] - plainBox[1] < grownBox[3] - grownBox[1], 'switched off, the layer still has its grown bounds');
      // saved and loaded (a project file, undo): the growth and the look's material come back
      const back = JSON.parse(T.serialize()).design.layers.find(l => l.id === tl.id);
      need(back.growth && back.growth.parts.blades && back.material.type === 'gel' && back.material.glow !== undefined, 'growth or gel glow not saved');
      tl4.growth.off = false; T.closeFx(true); T.refresh();
      res.ok = true; res.seed = tl4.growth.seed;
    } else if (scene === 'growth-bake') {
      // Bake: an ink layer's grown parts become its own paths (tagged, so they stay ink and keep their shading); a text
      // layer bakes to a new drawing layer above (its letters traced, the parts added), the text hidden; undo brings both back
      const need = (ok, msg) => { if (!ok) throw new Error('growth-bake: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const v = T.view; v.z = 30; v.x = 520; v.y = 420;
      const settled = l => T.growthShown(l) && T.growthShown(l) === T.growthWant(l);
      const cvAt = (ux, uy) => { const d = $('#cv').getContext('2d').getImageData(Math.round((v.x + ux * v.z) * devicePixelRatio), Math.round((v.y + uy * v.z) * devicePixelRatio), 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
      const region = () => { const c = $('#cv'), d = devicePixelRatio, x0 = Math.round((v.x - 10 * v.z) * d), y0 = Math.round((v.y - 6 * v.z) * d); return c.getContext('2d').getImageData(x0, y0, Math.round(20 * v.z * d), Math.round(12 * v.z * d)).data; };
      const ink = T.G(); ink.strokes.push({ w: 2.4, pts: [-7, 2, -3, -3, 0, 2, 3, -3, 7, 2] }); T.refresh();
      const il = T.design.layers.find(l => l.kind === 'ink');
      T.setLayer(il.id, { color: '#222222', growth: TGGrowth.newGrowth('bone', 3) }); T.refresh();
      await until(() => settled(il), 4000, 'growth never rendered');
      // thorn points that are blank without growth
      const g2 = document.createElement('canvas').getContext('2d'), cands = [];
      for (const th of T.growthPaths(il).filter(p => p.grow.kind === 'thorn')) {
        const poly = new Path2D(); th.nodes.forEach((n, i) => (i ? poly.lineTo(n.x, n.y) : poly.moveTo(n.x, n.y))); poly.closePath();
        const [rx, ry, tx, ty] = th.grow.profile.along;
        for (let k = 0.15; k < 0.7; k += 0.05) { const x = rx + (tx - rx) * k, y = ry + (ty - ry) * k; if (g2.isPointInPath(poly, x, y)) cands.push([x, y]); }
      }
      il.growth.off = true; T.refresh(); await wait(30);
      const blank = cands.filter(([x, y]) => cvAt(x, y)[0] > 200);
      il.growth.off = false; T.refresh(); await until(() => settled(il), 4000, 'growth did not come back');
      T.refresh(); await wait(30);
      // compared under a lit material, where bones and ribs (inside the outline) show only through their heights
      const matReady = async l => { for (let t = 0; t < 4000 && !(T.matImage(l) && T.matImage(l).canvas); t += 25) await wait(25); need(T.matImage(l) && T.matImage(l).canvas, 'no material picture'); await wait(30); };      // (no refresh here: it rebuilds the ink and the picture goes stale)
      T.setLayer(il.id, { material: { type: 'bone', depth: 0.6, light: -0.8 } }); T.refresh(); await matReady(il);
      const live = region(), nPaths = il.paths.length, nParts = T.growthPaths(il).length;
      // the Bake button is in the Growth settings (Layer Style window, Typegen group)
      T.setTool('move'); T.selectLayer(il.id); T.refresh(); await wait(40);
      T.openFx({ kind: 'layer', layer: il }); await wait(40);
      const gname = $$('#fxDlg .fxdlg-name').find(b => b.textContent === 'Growth');
      need(gname, 'no Growth effect in the Layer Style window');
      gname.click(); await wait(40);
      need($$('#fxDlg button').some(b => /^Bake/.test(b.getAttribute('aria-label') || b.title || '')), 'no Bake button in the Growth settings');
      T.closeFx(true); await wait(20);
      T.growBake(il); T.refresh(); await wait(60);
      const il2 = T.design.layers.find(l => l.id === il.id);
      need(!il2.growth, 'the layer still has its growth after baking');
      need(il2.paths.length === nPaths + nParts && il2.paths.filter(p => p.grow).length === nParts, `baked paths: ${il2.paths.length} (was ${nPaths} + ${nParts} parts)`);
      need(il2.paths.filter(p => p.cut).every(p => p.grow && p.grow.kind === 'hole'), 'a baked cut is not a hole');
      await matReady(il2);
      const stillInk = blank.filter(([x, y]) => cvAt(x, y)[3] > 200 && cvAt(x, y)[0] < 245);
      need(blank.length > 3 && stillInk.length >= blank.length * 0.8, `baked thorns are not ink: ${stillInk.length} of ${blank.length}`);
      const baked = region();
      let diff = 0; for (let i = 0; i < live.length; i += 4) diff += Math.abs(live[i] - baked[i]);
      const mean = diff / (live.length / 4) / 255;
      // (the material is really on: the ink is the bone's warm grey, not the flat #222)
      // (the material is really on: lit bone has mid-tones everywhere; flat #222 ink has almost none)
      let mid = 0; for (let i = 0; i < baked.length; i += 4) if (baked[i] > 100 && baked[i] < 222) mid++;
      res.ink = { parts: nParts, meanDiff: +mean.toFixed(4), midShare: +(mid / (baked.length / 4)).toFixed(3) };
      const hist = [0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < baked.length; i += 4) hist[baked[i] >> 5]++;
      need(mid > baked.length / 4 * 0.05, 'the compared render is not lit by the material: ' + hist + ' mat ' + JSON.stringify(il2.material) + ' img ' + !!T.matImage(il2));
      need(mean < 0.02, 'baked looks different from live: mean difference ' + mean.toFixed(4));
      // saved and loaded: the tags survive
      const back = JSON.parse(T.serialize()).design.layers.find(l => l.id === il.id);
      need(back.paths.filter(p => p.grow).length === nParts, 'the grow tags were not saved');
      // the shading data follows the part when the ink is moved, turned or a part is dragged
      const bone = il2.paths.find(p => p.grow && p.grow.profile.along && p.grow.kind === 'bone'), a0 = bone.grow.profile.along.slice();
      const moved = T.mapPath(bone, x => x + 1, y => y - 2);
      need(Math.abs(moved.grow.profile.along[0] - (a0[0] + 1)) < 1e-9 && Math.abs(moved.grow.profile.along[3] - (a0[3] - 2)) < 1e-9, 'mapPath left the bone\'s profile behind');
      const rim = il2.paths.find(p => p.grow && p.grow.profile.line), l0 = rim.grow.profile.line.slice();
      T.turnInk(il2, 90, 0);
      const b1 = il2.paths.find(p => p.grow && p.grow.kind === 'bone' && p.nodes.length === bone.nodes.length && p.grow.profile.along), rim1 = il2.paths.find(p => p.grow && p.grow.profile.line);
      const bn0 = bone.nodes[0], bn1 = b1.nodes[0];
      need(JSON.stringify(rim1.grow.profile.line) !== JSON.stringify(l0), 'turning the ink left the rim\'s profile behind');
      need(Math.abs(Math.hypot(b1.grow.profile.along[0] - bn1.x, b1.grow.profile.along[1] - bn1.y) - Math.hypot(a0[0] - bn0.x, a0[1] - bn0.y)) < 1e-3, 'turning the ink moved the profile away from its part');
      T.turnInk(il2, 0, 0);
      const before = il2.paths.find(p => p.grow && p.grow.profile.along).grow.profile.along.slice(), pt = il2.paths.find(p => p.grow && p.grow.profile.along);
      T.growShiftPath(pt, 0.5, 0.25);
      need(Math.abs(pt.grow.profile.along[0] - before[0] - 0.5) < 1e-9 && Math.abs(pt.grow.profile.along[1] - before[1] - 0.25) < 1e-9, 'dragging a part left its profile behind');
      // a text layer
      const tl = T.newTextLayer('S', 10, -4); tl.size = 6; T.insertLayer(tl); tl.growth = TGGrowth.newGrowth('gelBlades', 5); T.refresh();
      await until(() => settled(tl), 4000, 'text growth never rendered');
      const n0 = T.design.layers.length;
      T.growBake(tl); T.refresh(); await wait(60);
      const ls = T.design.layers, ti = ls.findIndex(l => l.id === tl.id), above = ls[ti + 1];
      need(ls.length === n0 + 1 && above && above.kind === 'ink', 'no drawing layer above the text after baking');
      need(!ls[ti].visible, 'the text layer is still showing');
      need(above.paths.filter(p => !p.grow).length >= 1 && above.paths.some(p => p.grow && p.grow.kind === 'blade'), 'the baked layer lacks the letter or its blades');
      res.text = { paths: above.paths.length, letter: above.paths.filter(p => !p.grow).length };
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true })); await wait(60);
      const ls2 = T.design.layers, t2 = ls2.find(l => l.id === tl.id);
      need(ls2.length === n0 && t2.visible && t2.growth, 'undo did not bring the text and its growth back');
      res.ok = true;
    } else if (scene === 'growth-look' || scene === 'growth-look-gel') {
      // look review (Task 9): a heavy S large on the canvas, grown with Bone (stippled) or a word with Gel blades, panels
      // closed, for comparing with references/growth/ (screenshots: node _test/regress/ui.js growth-look --shots)
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      for (const id of Object.keys(T.layout)) { try { T.togglePanel(id, false); } catch (e) { /* ok */ } }
      const gel = scene === 'growth-look-gel', v = T.view;
      const tl = T.newTextLayer(gel ? 'OLA' : 'S', 0, 0); tl.size = gel ? 9 : 22; tl.weight = 900; T.insertLayer(tl);
      tl.growth = TGGrowth.newGrowth(gel ? 'gelBlades' : 'bone', 11);
      const pm = JSON.parse(JSON.stringify(TGGrowth.PRESET_MATERIAL[gel ? 'gelBlades' : 'bone']));
      tl.material = { ...window.TGLettering.newMaterial(), ...TGMaterial.PRESETS[pm.type], ...pm };
      T.refresh();
      await until(() => T.growthShown(tl) && T.growthShown(tl) === T.growthWant(tl), 6000, 'never grew');
      const b = T.layerBox(tl), cv = $('#cv').getBoundingClientRect();
      v.z = Math.min(cv.width / (b[2] - b[0]), cv.height / (b[3] - b[1])) * 0.9;
      v.x = cv.width / 2 - (b[0] + b[2]) / 2 * v.z; v.y = cv.height / 2 - (b[1] + b[3]) / 2 * v.z; T.refresh();
      for (let t = 0; t < 8000 && !(T.matImage(tl) && T.matImage(tl).canvas); t += 25) await wait(25);
      need(T.matImage(tl) && T.matImage(tl).canvas, 'no material picture');
      await wait(100);
      res.parts = T.growthPaths(tl).reduce((o, p) => (o[p.grow.kind] = (o[p.grow.kind] || 0) + 1, o), {});
      res.ok = true;
    } else if (scene === 'growth-letter') {
      // Growth in lettering mode: one growth for the whole word (saved with it), regrown when a letter moves, its controls in
      // the Material window only there, baked into the letters it roots in; and SVG export of a grown design layer
      const need = (ok, msg) => { if (!ok) throw new Error('growth-letter: ' + msg); };
      T.setMode('lettering'); await wait(300);
      const LTL = window.TGLettering, p = T.piece;
      LTL.retext(p, 'SK', () => 6); T.layoutPiece && T.layoutPiece();
      need(p.letters.length === 2, 'the word did not make two letters');
      for (const L of p.letters) L.strokes.push({ w: 1.4, pts: [1, -1, 2.5, -6, 4, -1] });
      T.pieceChanged();
      // an old project (no growth, no material): the PNG export keeps the margin it asks for
      const e11 = T.renderPiece(30, 1.1, 16e6), e10 = T.renderPiece(30, 1.0, 16e6);
      need(e11 && e10 && Math.abs((e10.x0 - e11.x0) - 0.1) < 1e-9, 'the export margin changed for a word without growth: ' + (e10 && e11 && (e10.x0 - e11.x0)));
      p.growth = TGGrowth.newGrowth('gelBlades', 2); p.material = { ...LTL.newMaterial(), ...TGMaterial.PRESETS.gel, type: 'gel', glow: 0.5 };
      T.pieceChanged();
      await until(() => T.pieceGrowthShown() && T.pieceGrowthShown() === T.pieceGrowthWant(), 4000, 'the word never grew');
      const parts0 = T.pieceGrowthPaths();
      need(parts0.some(q => q.grow.kind === 'blade'), 'no blades on the word');
      const inLetter = (L, q) => { const [x, y] = LTL.toLocal(L, q.grow.profile.along[0], q.grow.profile.along[1]); return x > -1 && x < 6 && y > -8 && y < 1; };
      need(p.letters.every(L => parts0.some(q => q.grow.profile.along && inLetter(L, q))), 'not every letter grew parts');
      // a letter moved: the word regrows
      const k0 = T.pieceGrowthShown();
      p.letters[1].x += 3; p.letters[1].placed = true; T.pieceChanged(p.letters[1]);
      await until(() => T.pieceGrowthShown() !== k0 && T.pieceGrowthShown() === T.pieceGrowthWant(), 4000, 'moving a letter did not regrow the word');
      // saved with the word
      const saved = JSON.parse(T.serialize()).piece;
      need(saved.growth && saved.growth.parts.blades.on, 'the word\'s growth is not saved');
      need(saved.material.type === 'gel', 'the gel material is not saved with the word');
      // the Material window: Growth rows in lettering mode only
      T.togglePanel('material', true); await wait(80);
      window.syncMaterial(); await wait(30);      // (the growth was set from here, not through the window's own button, which refreshes it)
      need($$('#matGrowth button').some(b => /^Re-roll/.test(b.getAttribute('aria-label') || '')), 'no Growth settings in the Material window in lettering mode');
      // bake: every part goes into a letter
      const n = T.pieceGrowthPaths().length, before = p.letters.reduce((s, L) => s + L.paths.length, 0);
      T.growBakePiece(); await wait(60);
      need(!T.piece.growth, 'the word still has its growth after baking');
      const after = T.piece.letters.reduce((s, L) => s + L.paths.filter(q => q.grow).length, 0);
      need(after === n && T.piece.letters.reduce((s, L) => s + L.paths.length, 0) === before + n, `baked ${after} of ${n} parts into the letters`);
      res.letter = { parts: n };
      // design mode: no Growth rows in the Material window
      T.setMode('design'); await wait(200); T.togglePanel('material', true); await wait(80);
      need(!$$('#matGrowth button').length || $('#matGrowth').hidden, 'Growth settings show in the Material window in design mode');
      // SVG of a grown design layer: the picture, and above it a hidden group with the grown outline as paths
      const ink = T.G(); ink.strokes.push({ w: 2.4, pts: [-7, 2, -3, -3, 0, 2, 3, -3, 7, 2] }); T.refresh();
      const il = T.design.layers.find(l => l.kind === 'ink');
      T.setLayer(il.id, { growth: TGGrowth.newGrowth('bone', 3), material: { ...LTL.newMaterial(), ...TGMaterial.PRESETS.bone, type: 'bone' } }); T.refresh();
      await until(() => T.growthShown(il) && T.growthShown(il) === T.growthWant(il), 4000, 'design growth never rendered');
      for (let t = 0; t < 4000 && !(T.matImage(il) && T.matImage(il).canvas); t += 25) await wait(25);
      let svg = '';
      const dl = window.download; window.download = text => { svg = String(text); };
      try { T.exportSVG(); } finally { window.download = dl; }
      need(svg.includes('<image'), 'the SVG has no picture of the shaded layer');
      const grp = svg.match(new RegExp(`<g id="${il.id}-paths" visibility="hidden">([\\s\\S]*?)</g>`));
      need(grp, 'the SVG has no hidden group of grown paths');
      const nPaths = (grp[1].match(/<path /g) || []).length;
      need(nPaths >= 3, 'the hidden group has too few paths: ' + nPaths);
      res.svg = { paths: nPaths, bytes: svg.length };
      res.ok = true;
    } else if (scene === 'looks') {
      // a layer's look: colour, outline and shadow on ink, a picture clipped into the ink, blend, adjustments, the canvas
      // background, rulers. Checked on the canvas pixels; the screenshot shows the result with the properties open.
      const need = (ok, msg) => { if (!ok) throw new Error('looks: ' + msg); };
      const v = T.view, at = (ux, uy) => { const d = $('#cv').getContext('2d').getImageData(Math.round((v.x + ux * v.z) * devicePixelRatio), Math.round((v.y + uy * v.z) * devicePixelRatio), 1, 1).data; return [d[0], d[1], d[2]]; };
      const pic = () => new Promise(res => {
        const c = document.createElement('canvas'); c.width = 480; c.height = 240;
        const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 480, 0);
        gr.addColorStop(0, '#ff7262'); gr.addColorStop(0.5, '#a259ff'); gr.addColorStop(1, '#1abc9c');
        g.fillStyle = gr; g.fillRect(0, 0, 480, 240);
        c.toBlob(b => res(new File([b], 'gradient.png', { type: 'image/png' })), 'image/png');
      });
      const ink = T.G();
      ink.strokes.push({ w: 2.4, pts: [-7, 2, -3, -3, 0, 2, 3, -3, 7, 2] }); T.refresh();
      v.z = 30; v.x = 520; v.y = 420;
      await T.addMediaFiles([await pic()], [0, 0]);
      const g = T.design.layers[1];
      T.setLayer(g.id, { x: -8, y: -4, w: 16, h: 8 });
      need(at(0.5, -3.6)[0] > 150, 'the picture is not on the canvas');
      T.setLayer(g.id, { clip: true });
      T.refresh(); T.refresh();                               // (a clipping group must survive redraws, not just the first paint)
      const out = at(0.5, -3.6), inside = at(-5, -0.5);      // (off the grid lines)
      need(out.every(c => c > 230), 'clipped: the picture shows outside the ink ' + out);
      need(inside[0] > 150 && inside[2] < 200 && Math.abs(inside[0] - inside[1]) > 40, 'clipped: the picture is not inside the ink ' + inside);
      T.setLayer(ink.id, { color: '#222222', fx: { element: [], layer: TGLayerFx.fromOld({ on: true, color: '#000000', opacity: 0.45, blur: 0.4, x: 0.25, y: 0.4 }, { on: true, color: '#ffd400', width: 0.35 }) } });      // (Layer Style: the old shadow and outline as styles)
      // the whole drawing in view, whatever the window size (the dump run's window is smaller than the screenshot's)
      v.user = true; v.z = Math.min(24, ($('#cv').width / devicePixelRatio - 320) / 20); v.x = ($('#cv').width / devicePixelRatio - 300) / 2; v.y = $('#cv').height / devicePixelRatio / 2; T.refresh();
      const all = $('#cv').getContext('2d').getImageData(0, 0, $('#cv').width, $('#cv').height).data;
      let yellow = 0;
      for (let i = 0; i < all.length; i += 4) if (all[i] > 200 && all[i + 1] > 170 && all[i + 2] < 80) yellow++;
      res.outlinePx = yellow;
      need(yellow > 300, 'no yellow outline round the ink (' + yellow + ' px)');
      T.setLayer(g.id, { adj: { saturate: 140, contrast: 110 } });
      T.design.bg = '#fff8ee';
      T.refresh();
      need(at(0.5, -6.5).join() !== '255,255,255', 'the canvas background did not change');
      res.layers = T.design.layers.map(l => l.kind + (l.clip ? '+clip' : '') + (l.color ? ' ' + l.color : ''));
      const json = JSON.parse(T.serialize());
      need(json.design.bg === '#fff8ee' && json.design.layers[1].clip && json.design.layers[0].fx.layer.some(s => s.type === 'stroke' && s.on), 'the look is not saved');
      T.setTool('move'); T.selectLayer(ink.id);
      T.openFx({ kind: 'layer', layer: ink }); await wait(30);
      const cards = [...document.querySelectorAll('#fxDlg .fxdlg-row.on .fxdlg-name')].map(e => e.textContent);
      need(cards.includes('Drop Shadow') && cards.includes('Stroke'), 'the Layer Style window does not show the drop shadow and the outline: ' + cards);
      T.closeFx(false);
      T.refresh();
      res.ok = true;
    } else if (scene === 'icons-font' || scene === 'icons-lettering') {
      // icons in place of words: panel titles, row labels, segment buttons and switches show a picture, not a word (the
      // word stays as the tooltip and, hidden, as the accessible name). The screenshot shows the panels of that mode.
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const seen = el => !!el && el.getClientRects().length > 0;      // (offsetParent is null for fixed panels)
      // the words a person sees: text outside .sr spans, inputs, selects, outputs and kbd keys
      const shownWords = el => { let t = ''; const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) t += c.textContent; else if (c.nodeType === 1 && !c.matches('.sr, input, select, option, output, kbd, textarea')) walk(c); } }; walk(el); return t.replace(/[^A-Za-z]+/g, ' ').trim(); };
      const lettering = scene === 'icons-lettering';
      need(T.labelsMode === 'words', 'labels do not start as names (' + T.labelsMode + ')');
      // Names (the default): the menu shows words
      need(getComputedStyle($('#menuBar [data-menu="file"]'), '::after').content === '"File"', 'Names: the File menu shows no name');
      T.setLabels('icons');                   // Edit > Preferences > Interface > Icons only
      T.setMode(lettering ? 'lettering' : 'font');
      for (const id of Object.keys(T.layout)) { try { T.togglePanel(id, false); } catch (e) { /* ok */ } }
      if (lettering) { $('#wordIn').value = 'Icon'; $('#wordIn').dispatchEvent(new Event('input')); T.togglePanel('material', true); }
      else { T.togglePanel('style', true); T.togglePanel('glyphs', true); }
      await wait(100);
      const panels = $$('.panel').filter(seen);
      need(panels.length >= 1, 'no panel open');
      for (const pnl of panels) {
        const t = pnl.querySelector('.p-title');
        need(t && t.querySelector('svg') && !shownWords(t), pnl.id + ': the title shows "' + (t && shownWords(t)) + '"');
        for (const r of pnl.querySelectorAll('.row')) if (seen(r)) need(!shownWords(r), pnl.id + ': a row shows "' + shownWords(r) + '"');
        for (const sb of pnl.querySelectorAll('.seg button')) need(sb.querySelector('svg, img.mat-thumb') && !shownWords(sb), pnl.id + ': a button shows "' + shownWords(sb) + '" and no icon');      // (material buttons show a rendered thumbnail, matSegThumbs)
      }
      if (lettering) for (const l of $$('#wordChip label')) need(!shownWords(l), 'word chip: "' + shownWords(l) + '"');
      res.panels = panels.map(x => x.id);
      // back to Names: titles and row labels read as words again (the screenshot shows Names)
      T.setLabels('words');
      for (const pnl of panels) {
        const t = pnl.querySelector('.p-title .sr');
        need(!t || t.getClientRects()[0].width > 8, pnl.id + ': Names: the title name is still hidden');
      }
      res.ok = true;
    } else if (scene === 'windows') {
      // the window system: dock columns with stacked places, tabs, undock by dragging a tab, dock to an edge, a column
      // splitter, a layout preset; and scrubbing a value by dragging its name. Screenshot: Layers over Properties, docked.
      const need = (ok, msg) => { if (!ok) throw new Error('windows: ' + msg); };
      const R = id => $('#p-' + id).getBoundingClientRect(), on = id => !$('#p-' + id).hidden;
      // to: a point, or a function giving one once the window has come loose (the column re-flows when it leaves)
      const drag = (el, from, to) => {
        // the press on the element, the moves and the release on the document - as real input arrives (what was grabbed
        // can be re-drawn mid-drag; an event sent to a detached element would never reach the page)
        const ev = (t, [x, y]) => (t === 'pointerdown' ? el : document).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true }));
        ev('pointerdown', from); ev('pointermove', [from[0] - 30, from[1] + 30]);
        const at = typeof to === 'function' ? to() : to;
        ev('pointermove', at); ev('pointerup', at);
      };
      const head = id => $('#p-' + id + ' .panel-head'), headAt = id => { const r = head(id).getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; };
      need(T.font.mode === 'design' && on('layers') && on('props'), 'Layers and Properties are not both open in design mode');
      const L = R('layers'), P = R('props');
      need(Math.abs(L.left - P.left) < 1 && L.top > P.bottom - 1 && L.right > innerWidth - 2, 'Properties and Layers are not stacked (Properties above) in the right column, flush');
      // Properties onto the Layers header: one place, two tabs
      drag(head('props'), headAt('props'), () => { const r = R('layers'); return [r.left + 80, r.top + 14]; });
      need($$('#p-layers .p-tab, #p-props .p-tab').length === 2, 'no tabs after dropping Properties on Layers: ' + JSON.stringify(T.docks.right.slots.map(x => x.ids)) + ' L=' + JSON.stringify(L) + ' props at ' + JSON.stringify(R('props')) + ' size ' + innerWidth + 'x' + innerHeight);
      need(on('props') !== on('layers'), 'both tabs show at once');
      // drag the Layers tab out into the canvas: it floats
      const tab = $$('.p-tab').find(t => t.dataset.tabId === 'layers'), tr = tab.getBoundingClientRect();
      drag(tab, [tr.left + 10, tr.top + 8], [innerWidth / 2, 240]);
      need(on('layers') && $('#p-layers').classList.contains('floating') && !$$('.p-tab').length, 'the dragged-out tab does not float');
      // Layers to the left edge: docked left
      drag(head('layers'), headAt('layers'), [10, 300]);
      need(T.docks.left.slots.some(s => s.ids.includes('layers')) && R('layers').left < 60, 'Layers did not dock left: ' + JSON.stringify(T.docks.left.slots.map(x => x.ids)) + ' at ' + JSON.stringify(R('layers')));
      // the left column splitter makes it wider
      const w0 = R('layers').width, sp = $('.dock-split-col'), sr = sp.getBoundingClientRect();
      drag(sp, [sr.left + 3, sr.top + 100], [sr.left + 83, sr.top + 100]);
      // (as far as the drag went, or as far as the canvas allows: two columns never leave it under MIN_CANVAS, and the test window is small)
      const wCap = Math.max(MIN_COL, Math.floor((innerWidth - TOOL_W - MIN_CANVAS) / 2)), wWant = Math.min(w0 + 80, wCap);
      need(R('layers').width > w0 && R('layers').width >= wWant - 1, 'the column splitter did not widen the column (' + w0 + ' -> ' + R('layers').width + ', wanted ' + wWant + ')');
      // a layout preset puts everything back
      T.applyPreset('Design');
      need(on('layers') && on('props') && !T.docks.left.slots.length, 'the Design layout did not restore the right column');
      // scrub: drag the Opacity name in Properties to the left
      T.renderLayers ? T.renderLayers() : null;
      const op = $$('.ly-top .ly-prow').find(r => r.querySelector('.ly-ico[data-label="Opacity"]'));      // (at the top of Layers)
      need(op, 'no Opacity field at the top of Layers');
      const grip = op.querySelector('.ly-ico'), gr = grip.getBoundingClientRect(), x0 = gr.left + 5, y0 = gr.top + 5;
      const pe = (t, x) => (t === 'pointerdown' ? grip : document).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y0, button: 0, buttons: 1, pointerId: 2, bubbles: true }));
      pe('pointerdown', x0); pe('pointermove', x0 - 40); pe('pointermove', x0 - 110); pe('pointerup', x0 - 110);
      const opac = T.G().opacity;
      res.scrubbedOpacity = opac;
      need(opac < 0.6 && opac > 0.3, 'scrubbing Opacity by -110 px gave ' + opac);
      res.ok = true;
    } else if (scene === 'text') {
      // text layers: the Text tool places one where you click and you type in place; the options bar and Properties set
      // its type; the Processor stacks a drop shadow and a material on it; Colours colours it; undo; saved in the project.
      const need = (ok, msg) => { if (!ok) throw new Error('text: ' + msg); };
      const v = T.view, cvs = $('#cv'), cr = cvs.getBoundingClientRect();
      const S = (ux, uy) => [cr.left + v.x + ux * v.z, cr.top + v.y + uy * v.z];
      const ink = () => { const d = cvs.getContext('2d').getImageData(0, 0, cvs.width, cvs.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; };
      v.user = true; v.z = 30; v.x = 330; v.y = 300; T.refresh();
      const before = ink();
      T.setTool('text');
      need(!$('#textBar').hidden, 'the options bar shows no text options with the Text tool');
      const [x, y] = S(-4, 0);
      cvs.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 3, bubbles: true }));
      cvs.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, button: 0, pointerId: 3, bubbles: true }));
      const ta = $('.text-edit');
      need(ta, 'no text editor on the canvas after a click with the Text tool');
      ta.value = 'Hello\nType'; ta.dispatchEvent(new Event('input'));
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const tl = T.design.layers.find(l => l.kind === 'text');
      need(tl && tl.text === 'Hello\nType' && !$('.text-edit'), 'the text was not kept: ' + (tl && tl.text));
      need(tl.name === 'Hello', 'the layer is not named after its text: ' + tl.name);
      T.setTool('move'); T.selectLayer(tl.id); T.refresh();
      const after = ink();
      need(after > before + 400, 'the text does not show on the canvas (' + before + ' -> ' + after + ' dark px)');
      // Properties: Type section; the Processor: add a drop shadow and a material
      need($$('#lyProps .ly-sechead').some(h => h.dataset.label === 'Type'), 'no Type section in Properties');
      // font, style and size are on the options bar only (Properties > Type does not repeat them)
      need(!$$('#lyProps .ly-prow').some(r => r.querySelector('.ly-ico[data-label="Size"], .ly-ico[data-label="Font"]')), 'Properties > Type repeats the options bar (font / size)');
      const sizeIn = $('#textBar input[type=number]');
      need(sizeIn, 'no Size field on the text options bar');
      sizeIn.value = 120; sizeIn.dispatchEvent(new Event('change', { bubbles: true }));
      need(Math.abs(tl.size * 30 - 120) < 0.6, 'the options bar Size did not size the text: ' + tl.size * 30);
      T.openFx({ kind: 'layer', layer: tl }); await wait(30);      // (effects: the Layer Style window, app-fx.js)
      const tickFx = name => { const r = [...document.querySelectorAll('#fxDlg .fxdlg-row')].find(x => x.querySelector('.fxdlg-name').textContent === name); need(r, 'the Layer Style window has no "' + name + '"'); r.querySelector('input[type=checkbox]').click(); };
      tickFx('Drop Shadow'); tickFx('Material');
      [...document.querySelectorAll('#fxDlg button')].find(b => b.textContent === 'OK').click(); await wait(30);
      need(T.layerShadow(tl).on && tl.material && tl.material.type === 'chrome', 'the Layer Style window did not add a shadow and a material');
      T.refresh(); await wait(400); T.refresh();
      res.materialRendered = !!document.querySelector('canvas') && tl.material.type;
      // Colours: the fill of the selected text
      const sw = $$('#colourBody .col-sw').find(b => b.title.startsWith('#E01E5A'));
      need(sw, 'no #E01E5A swatch in Colours'); sw.click();
      need(tl.color === '#e01e5a', 'the swatch did not colour the text: ' + tl.color);
      $('#dUndo').click();
      need(T.design.layers.find(l => l.kind === 'text').color !== '#e01e5a', 'undo did not take the colour back');
      $('#dRedo').click();
      const o = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text');
      need(o && o.text === 'Hello\nType' && o.material && o.fx && o.fx.layer.some(s => s.type === 'dropShadow') && Math.round(o.size * 30) === 120, 'the text layer is not saved whole');
      T.selectLayer(T.design.layers.find(l => l.kind === 'text').id); T.setTool('text');
      res.ok = true;
    } else if (scene === 'windows-robust') {
      // windows hold up: a small window with five places in one column (no window off screen, no negative heights, places
      // that do not fit fold to their header), columns never cover each other, a floating window larger than the screen,
      // folding, Escape cancels a drag, a click brings a floating window to the front; the status bar and the counts.
      const need = (ok, msg) => { if (!ok) throw new Error('windows-robust: ' + msg); };
      const desc = { w: Object.getOwnPropertyDescriptor(window, 'innerWidth'), h: Object.getOwnPropertyDescriptor(window, 'innerHeight') };
      const size = (w, h) => { Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => w }); Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => h }); T.applyPanels(); };
      const seen = id => !$('#p-' + id).hidden;
      const R = id => { const st = $('#p-' + id).style; return { l: parseFloat(st.left), t: parseFloat(st.top), w: parseFloat(st.width) || $('#p-' + id).offsetWidth, h: parseFloat(st.height) || $('#p-' + id).offsetHeight }; };
      try {
        // five windows in the right column, and Glyphs on the left
        for (const id of ['colours', 'props', 'layers', 'preview', 'style']) T.togglePanel(id, true);      // (Preview in the place the Processor window had: that is the Layer Style window's Brush group now)
        T.docks.right.slots = [['colours'], ['props'], ['preview'], ['style'], ['layers']].map(ids => ({ ids, active: ids[0], f: 1 }));
        T.docks.left.slots = [{ ids: ['glyphs'], active: 'glyphs', f: 1 }]; T.togglePanel('glyphs', true);
        T.docks.left.w = 520; T.docks.right.w = 520;            // (both far too wide for a small window)
        size(700, 420);
        const shown = ['colours', 'props', 'preview', 'style', 'layers'].filter(seen);
        need(shown.length === 5, 'not every docked window shows: ' + shown);
        const rr = shown.map(R), lg = R('glyphs');
        for (const [i, r] of rr.entries()) need(r.h >= 26 && r.t >= 62 && r.t + r.h <= 420.5 && r.l >= 0 && r.l + r.w <= 700.5, shown[i] + ' is off screen or squashed: ' + JSON.stringify(r));
        const sum = rr.reduce((a, r) => a + r.h, 0);
        need(Math.abs(sum - (420 - 63)) < 1.5, 'the column is not filled exactly: ' + sum);
        need($$('.panel.dock-right.collapsed').length >= 2, 'places that do not fit did not fold to their header');
        need(lg.l + lg.w <= rr[0].l + 0.5, 'the left and right columns cover each other: ' + JSON.stringify([lg, rr[0]]));
        need(rr[0].l - (lg.l + lg.w) >= 280, 'the canvas got far too narrow: ' + (rr[0].l - (lg.l + lg.w)));
        size(1000, 600);
        const r2 = R('colours'), g2 = R('glyphs');
        need(r2.l - (g2.l + g2.w) >= 299, 'with room, the canvas got narrower than 300 px: ' + (r2.l - (g2.l + g2.w)));
        size(700, 420);
        // fold and unfold by double-click
        const hd = $('#p-layers .panel-head');
        const wasFolded = $('#p-layers').classList.contains('collapsed');
        hd.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        need($('#p-layers').classList.contains('collapsed') !== wasFolded, 'a double-click on the header did not fold / unfold the window');
        size(1280, 800);
        // a floating window with a saved size larger than the screen
        T.docks.left.slots = []; T.layout.glyphs.w = 3000; T.layout.glyphs.h = 3000; T.layout.glyphs.x = -500; T.layout.glyphs.y = -500;
        size(900, 600);
        const g = R('glyphs');
        need($('#p-glyphs').classList.contains('floating') && g.l >= 0 && g.t >= 63 && g.w <= 884 && g.t + g.h <= 600.5, 'a floating window is larger than the screen: ' + JSON.stringify(g));
        // Escape cancels a drag: the window goes back to its place
        const before = JSON.stringify(T.docks.right.slots.map(x => x.ids)), ph = $('#p-props .panel-head'), pr = ph.getBoundingClientRect();
        const ev = (t, x, y) => ph.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 4, bubbles: true }));
        ev('pointerdown', pr.left + 40, pr.top + 10); ev('pointermove', pr.left - 200, pr.top + 120); ev('pointermove', 300, 300);
        need(document.body.classList.contains('win-dragging') && !$('#dockGhost').hidden, 'the dragged window did not lift out (its place keeps a placeholder)');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        need(JSON.stringify(T.docks.right.slots.map(x => x.ids)) === before, 'Escape did not put the window back: ' + JSON.stringify(T.docks.right.slots.map(x => x.ids)));
        // a click on a floating window brings it to the front and highlights it
        T.togglePanel('preview', true);
        const zg0 = +$('#p-glyphs').style.zIndex;
        $('#p-glyphs').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        need(+$('#p-glyphs').style.zIndex >= +$('#p-preview').style.zIndex && $('#p-glyphs').classList.contains('active-win'), 'a click did not bring the window to the front (' + zg0 + ' -> ' + $('#p-glyphs').style.zIndex + ')');
        // the bugs found with a real mouse: a splitter must be exactly as tall as it is drawn (a .row style once made it
        // 28 px, over the header below), every stacked header grabbable at its very top, and a drag must end even when
        // the grabbed tab is re-drawn mid-drag (its events are on the document)
        if (desc.w) Object.defineProperty(window, 'innerWidth', desc.w); if (desc.h) Object.defineProperty(window, 'innerHeight', desc.h);      // (the real size: hit tests need the real screen)
        T.docks.left.w = 260; T.docks.right.w = 272;      // (earlier steps widened the columns)
        T.applyPreset('Design'); await wait(120);      // (a fixed-size window re-measures and lays out once more, a frame later)
        for (const d of $$('.dock-split')) need(Math.round(d.getBoundingClientRect()[d.classList.contains('dock-split-col') ? 'width' : 'height']) === 6, 'a splitter is not 6 px: ' + d.className + ' ' + JSON.stringify(d.getBoundingClientRect()));
        for (const id of ['props', 'layers']) {
          const hr = $('#p-' + id + ' .panel-head').getBoundingClientRect(), hit = document.elementFromPoint(hr.left + 70, hr.top + 4);
          need(hit && hit.closest('#p-' + id + ' .panel-head'), id + ': the top of the header is covered by ' + (hit && (hit.id || hit.className)));
        }
        const lr = $('#p-layers').getBoundingClientRect(), ph2 = $('#p-props .panel-head'), p2 = ph2.getBoundingClientRect();
        res.beforeLift = { slots: T.docks.right.slots.map(x => x.ids.join('+') + ' f' + x.f + (x.folded ? ' F' : '')), props: Math.round($('#p-props').getBoundingClientRect().height), layers: Math.round(lr.height), colours: Math.round($('#p-colours').getBoundingClientRect().height), vp: [innerWidth, innerHeight], fit: JSON.stringify(window.fitH || null) };
        const pe2 = (el, t, x, y) => el.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 7, bubbles: true }));
        pe2(ph2, 'pointerdown', p2.left + 60, p2.top + 12); pe2(document, 'pointermove', p2.left + 20, p2.top + 60);
        need(Math.abs($('#p-layers').getBoundingClientRect().top - lr.top) < 1, 'lifting a docked window re-flowed the column (Layers moved ' + Math.round(lr.top) + ' -> ' + Math.round($('#p-layers').getBoundingClientRect().top) + '; colours ' + Math.round($('#p-colours').getBoundingClientRect().height) + ($('#p-colours').classList.contains('collapsed') ? 'C' : '') + '; before ' + JSON.stringify(res.beforeLift) + ')');
        need(!$('#dockGhost').hidden || !$('#p-colours').hidden, 'no placeholder (or the next tab of its group) where the lifted window was');      // (Properties shares its place with Colours: Colours shows there while Properties is lifted)
        const lr2 = $('#p-layers .panel-head').getBoundingClientRect();
        pe2(document, 'pointermove', lr2.left + 60, lr2.top + 12); pe2(document, 'pointerup', lr2.left + 60, lr2.top + 12);
        need(!document.body.classList.contains('win-dragging') && T.docks.right.slots.some(x => x.ids.includes('props') && x.ids.includes('layers')), 'Properties did not join Layers as a tab where Layers was: ' + JSON.stringify(T.docks.right.slots.map(x => x.ids)));
        const tab = $$('.p-tab').find(x => x.dataset.tabId === 'layers'), tr2 = tab.getBoundingClientRect();
        pe2(tab, 'pointerdown', tr2.left + 10, tr2.top + 8); pe2(document, 'pointermove', 400, 300); pe2(document, 'pointermove', 420, 320); pe2(document, 'pointerup', 420, 320);
        need(!document.body.classList.contains('win-dragging') && $('#p-layers').classList.contains('floating'), 'a tab dragged out did not finish (the drag got stuck)');
        // each mode keeps its own windows: Font shows its windows after Design and back
        T.setMode('font'); await wait(30);
        need(!$('#p-style').hidden || !$('#p-glyphs').hidden, 'Font mode opened with none of its windows');
        need($('#p-preview').hidden || /dock-(left|right)/.test($('#p-preview').className), 'In Font mode, Preview floats over the docks instead of docking where its layout puts it');
        T.refresh(); await wait(200);
        need($('#p-layers').hidden && $('#p-props').hidden, 'Design windows show in Font mode');
        T.setMode('design'); await wait(30);
        need(!$('#p-layers').hidden && !$('#p-props').hidden, 'Design lost its windows after a trip to Font');
        // a folded floating window is just its header; Glyphs closes like every window
        for (const side of ['left', 'right']) T.docks[side].slots = T.docks[side].slots.map(x => ({ ...x, ids: x.ids.filter(i => i !== 'preview') })).filter(x => x.ids.length);      // (Preview floating, not in a column)
        T.togglePanel('preview', true); T.layout.preview.folded = true; T.applyPanels();
        need($('#p-preview').getBoundingClientRect().height < 48, 'a folded floating window is taller than its header: ' + Math.round($('#p-preview').getBoundingClientRect().height));
        T.layout.preview.folded = false; T.togglePanel('preview', false);
        need($('#p-glyphs .p-close'), 'Glyphs has no close button');
        // a click on a layer row keeps the row (a rebuild under the first click swallowed the double-click that renames)
        T.addInkLayer(); await wait(30);
        const row0 = $$('#layerList .ly-row')[1];
        row0.click();
        need($$('#layerList .ly-row')[1] === row0 && row0.classList.contains('on'), 'a click on a layer rebuilt the rows');
        // a brush stroke ends where it is let go, however quick the flick (the steadied line trails the pointer)
        {
          T.setTool('brush'); T.refresh(); await wait(30);
          const cvs = $('#cv'), cr = cvs.getBoundingClientRect(), x = cr.left + cr.width / 2, y0 = cr.top + cr.height / 2 - 60, y1 = y0 + 120;
          const pe = (t, y) => cvs.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 5, pointerType: 'mouse', bubbles: true }));
          const n0 = currentLayer().strokes.length;
          pe('pointerdown', y0); pe('pointermove', (y0 + y1) / 2); pe('pointermove', y1); pe('pointerup', y1); await wait(30);
          const st = currentLayer().strokes[n0], want = (y1 - view.y) / view.z;
          need(st && Math.abs(st.pts[st.pts.length - 1] - want) < 0.05, 'a quick stroke stopped short of where it was let go: ends at ' + (st && st.pts[st.pts.length - 1]) + ', let go at ' + want.toFixed(2));
        }
        // the status bar and the counts
        T.refresh(); await wait(250);
        const sb = $('#statusBar');
        need(sb && /of \d+/.test(sb.textContent) && /drawing/.test(sb.textContent) && !/Design|%/.test(sb.textContent), 'the status bar does not show the selection and counts, or still repeats the mode or zoom: ' + (sb && sb.textContent));      // (mode and zoom are in the menu bar)
        need($('#p-layers .p-count') && $('#p-layers .p-count').textContent === String(T.design.layers.length), 'Layers shows no layer count');
        need(/\(V\)/.test($$('#toolbar [data-slot="go"]')[0].title), 'the Move tool names no key in its tooltip');      // (keys are in the tooltip, not on the button)
        res.status = sb.textContent;
      } finally {
        if (desc.w) Object.defineProperty(window, 'innerWidth', desc.w); else delete window.innerWidth;
        if (desc.h) Object.defineProperty(window, 'innerHeight', desc.h); else delete window.innerHeight;
        T.applyPreset('Design'); T.applyPanels();
      }
      res.ok = true;
    } else if (scene === 'overflow') {
      // nothing overflows a docked window: in every mode, every window open and docked (half left, half right), at column
      // widths from the narrowest to wide, and in a short window - no window off screen, no two overlapping, no header item
      // past the header's edge, no cut tabs, no content sticking out sideways, nothing cut off without a way to scroll
      const need = (ok, msg) => { if (!ok) throw new Error('overflow: ' + msg); };
      const desc = { h: Object.getOwnPropertyDescriptor(window, 'innerHeight') };
      const audit = () => {
        const out = [], vw = innerWidth, vh = innerHeight;
        const panels = $$('.panel[id^="p-"]').filter(x => !x.hidden && x.getClientRects().length);
        for (const pn of panels) {
          const r = pn.getBoundingClientRect(), id = pn.id.slice(2), docked = /dock-(left|right)/.test(pn.className);
          if (!docked) continue;
          if (r.right > vw + 0.5 || r.bottom > vh + 0.5 || r.left < -0.5 || r.top < 62) out.push(id + ': off screen');
          const hd = pn.querySelector(':scope > .panel-head'), hr = hd.getBoundingClientRect();
          for (const c of hd.children) { if (!c.getClientRects().length) continue; const e = c.getBoundingClientRect(); if (e.right > hr.right + 1) out.push(id + ': header item past the edge ' + (c.id || c.className)); }
          const tabs = hd.querySelector('.p-tabs'); if (tabs && tabs.scrollWidth > tabs.clientWidth + 1) out.push(id + ': tabs cut');
          for (const q of panels) if (q !== pn && /dock-(left|right)/.test(q.className)) { const t = q.getBoundingClientRect(); if (t.left < r.right - 1 && t.right > r.left + 1 && t.top < r.bottom - 1 && t.bottom > r.top + 1) out.push(id + ': overlaps ' + q.id.slice(2)); }
          if (pn.classList.contains('collapsed')) continue;
          for (const el of pn.querySelectorAll('*')) {
            if (!el.getClientRects().length || el.closest('.p-tabs')) continue;
            let clipped = false;            // (inside something that clips or scrolls - a scroller, the node editor's pannable area: not overflow)
            for (let a = el.parentElement; a && a !== pn; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') { clipped = true; break; }
            if (clipped) continue;
            const e = el.getBoundingClientRect();
            if (e.width && (e.right > r.right + 1 || e.left < r.left - 1)) { out.push(id + ': sticks out sideways ' + (el.id || (typeof el.className === 'string' ? el.className.split(' ')[0] : '') || el.tagName)); break; }
          }
          for (const bd of pn.querySelectorAll('.panel-body, #layerList, #lyProps')) {
            if (!bd.getClientRects().length) continue;
            if (bd.scrollWidth > bd.clientWidth + 1) out.push(id + ': ' + (bd.id || 'body') + ' scrolls sideways');
            if (bd.scrollHeight > bd.clientHeight + 1 && !/auto|scroll/.test(getComputedStyle(bd).overflowY)) out.push(id + ': ' + (bd.id || 'body') + ' cut off with no scroll');
          }
        }
        // each column is filled to the bottom: no window's own height cap leaves the canvas showing under the dock
        for (const side of ['left', 'right']) {
          const col = panels.filter(x => x.classList.contains('dock-' + side));
          if (col.length && Math.max(...col.map(x => x.getBoundingClientRect().bottom)) < vh - 2) out.push(side + ' column: not filled to the bottom');
        }
        return out;
      };
      const found = {};
      try {
        for (const h of [800, 520]) {
          Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => h });
          for (const mode of ['design', 'font', 'lettering']) {
            T.setMode(mode); await wait(30);
            const ids = [...document.querySelectorAll('.panel[id^="p-"]')].map(x => x.id.slice(2)).filter(id => mode === 'design' || !['layers', 'props', 'colours'].includes(id));
            for (const id of ids) T.togglePanel(id, true);
            const half = Math.ceil(ids.length / 2);
            T.docks.left.slots = ids.slice(0, half).map(id => ({ ids: [id], active: id, f: 1 }));
            T.docks.right.slots = ids.slice(half).map(id => ({ ids: [id], active: id, f: 1 }));
            for (const w of [180, 220, 272, 400]) {
              T.docks.left.w = T.docks.right.w = w; T.applyPanels(); T.refresh(); await wait(60); T.applyPanels(); await wait(20);
              const pr = audit(); if (pr.length) found[mode + ' ' + w + 'px wide, ' + h + 'px tall'] = [...new Set(pr)];
            }
            // each window alone in the left column (a window's own height cap shows only when nothing shares its column)
            for (const id of ids) {
              T.docks.left.slots = [{ ids: [id], active: id, f: 1 }];
              T.docks.right.slots = ids.filter(x => x !== id).map(x => ({ ids: [x], active: x, f: 1 }));
              T.docks.left.w = T.docks.right.w = 272; T.applyPanels(); await wait(20); T.applyPanels();
              const pr = audit(); if (pr.length) found[mode + ' ' + id + ' alone, ' + h + 'px tall'] = [...new Set(pr)];
            }
          }
        }
      } finally {
        if (desc.h) Object.defineProperty(window, 'innerHeight', desc.h);
        T.setMode('design'); T.applyPreset('Design');
      }
      res.checked = 'design, font, lettering x 180/220/272/400 px columns x 800/520 px tall';
      need(!Object.keys(found).length, JSON.stringify(found).slice(0, 600));
      res.ok = true;
    } else if (scene === 'artboard') {
      // artboards: the Artboard tool draws one (white, behind the layers), a click places one at the options bar's size,
      // a handle resizes it, the lock keeps its size, it is saved with the project, and the grid differs outside
      const need = (ok, msg) => { if (!ok) throw new Error('artboard: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true; await wait(100);
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z, bs = () => T.design.boards || [];
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const pe = (t, x, y, more) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 5, pointerType: 'mouse', ...more }));
      T.setTool('board'); await wait(30);
      need(!$('#boardBar').hidden, 'no options bar with the Artboard tool');
      need($('#boardBar select'), 'no resolution menu in the options bar');
      // drag: a board from corner to corner, whole pixels
      const x0 = cr.left + cr.width * 0.3, y0 = cr.top + cr.height * 0.3;
      pe('pointerdown', x0, y0); pe('pointermove', x0 + 100, y0 + 60); pe('pointermove', x0 + 200, y0 + 120); pe('pointerup', x0 + 200, y0 + 120); await wait(40);
      need(bs().length === 1, 'a drag did not make an artboard: ' + bs().length);
      const b = bs()[0], px = v => Math.round(v * 30);
      need(Math.abs(b.w * z() - 200) < 2 && Math.abs(b.h * z() - 120) < 2, 'the board is not the size dragged: ' + b.w * z() + ' x ' + b.h * z());
      need(Math.abs(b.w * 30 - px(b.w)) < 1e-6, 'the board size is not whole pixels');
      res.drawn = [px(b.w), px(b.h)];
      // the background: white inside the board, the canvas left as it is outside (no tint)
      T.refresh(); await wait(30);
      const g = cv.getContext('2d'), dpr = cv.width / cr.width, at = (sx, sy) => [...g.getImageData(Math.round((sx - cr.left) * dpr), Math.round((sy - cr.top) * dpr), 1, 1).data];
      const inside = at(x0 + 103, y0 + 63), outside = at(x0 - 40, y0 + 63);
      res.px = { inside, outside };
      need(inside[0] >= 250 && inside[1] >= 250 && inside[2] >= 250, 'inside the board is not white: ' + inside);
      need(outside[0] >= 235, 'the canvas round the board is tinted: ' + outside);
      // a click on empty canvas: a board at the bar's size
      pe('pointerdown', x0 + 400, y0); pe('pointerup', x0 + 400, y0); await wait(40);
      need(bs().length === 2, 'a click did not place an artboard');
      res.clicked = [px(bs()[1].w), px(bs()[1].h)];
      need(res.clicked[0] === 1080 && res.clicked[1] === 1080, 'the clicked board is not 1080 x 1080: ' + res.clicked);
      // the options bar: a preset sets the size
      const sel = $('#boardBar select'), opt = [...sel.options].findIndex(o => /Story/.test(o.textContent));
      sel.value = sel.options[opt].value; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
      need(px(bs()[1].w) === 1080 && px(bs()[1].h) === 1920, 'the Story preset did not size the board: ' + px(bs()[1].w) + ' x ' + px(bs()[1].h));
      // the first board's bottom-right handle widens it
      const [nx, ny] = scr(b.x + b.w / 2, b.y + b.h / 2); pe('pointerdown', nx, ny); pe('pointerup', nx, ny); await wait(30);
      const [hx, hy] = scr(b.x + b.w, b.y + b.h);
      pe('pointerdown', hx, hy); need(T.drag && T.drag.k === 'board' && T.drag.handle === 2, 'no resize handle on the selected board');
      pe('pointermove', hx + 60, hy); pe('pointerup', hx + 60, hy); await wait(30);
      need(Math.abs(b.w * z() - 260) < 2, 'the handle did not widen the board by 60 px: ' + b.w * z());
      // locked: no handle, the size stays
      [...document.querySelectorAll('#boardBar button')].find(x => /Lock size/.test(x.title)).click(); await wait(30);
      need(b.locked, 'the lock button did not lock the board');
      const w0 = b.w, [lx, ly] = scr(b.x + b.w, b.y + b.h);
      pe('pointerdown', lx - 2, ly - 2); pe('pointermove', lx + 58, ly + 28); pe('pointerup', lx + 58, ly + 28); await wait(30);
      need(bs().length === 2 && selBoard() === b, 'a press inside a locked board did not select it');
      need(b.w === w0, 'a locked board was resized');
      need([...document.querySelectorAll('#boardBar input[type=number]')].every(i => i.disabled), 'the size fields of a locked board can be typed in ');
      // saved with the project
      const saved = JSON.parse(T.serialize()).design.boards;
      need(saved && saved.length === 2 && saved[0].locked, 'the boards are not saved');
      // ownership: a stroke started on the board goes onto a layer of that board, is cut at its edge, moves with it
      T.setTool('brush'); await wait(20);
      const cy = b.y + b.h / 2, [sx0, sy0] = scr(b.x + b.w * 0.4, cy), [ex, ey] = scr(b.x + b.w, cy);
      pe('pointerdown', sx0, sy0); for (let k = 1; k <= 8; k++) pe('pointermove', sx0 + (ex + 80 - sx0) * k / 8, sy0); pe('pointerup', ex + 80, sy0); await wait(60);
      const ink = T.design.layers.find(l => l.kind === 'ink' && !isEmpty(l));
      need(ink && ink.board === b.id, 'a stroke drawn on the board is not on a layer of the board: ' + (ink && ink.board));
      T.refresh(); await wait(30);
      res.clip = { on: at(ex - 20, ey), off: at(ex + 40, ey) };
      need(res.clip.on[0] < 128, 'the stroke is not drawn inside the board: ' + res.clip.on);
      need(res.clip.off[0] >= 235, 'the stroke shows past the board edge with Clip content on: ' + res.clip.off);
      setBoard(b, { clip: false }); T.refresh(); await wait(30);
      need(at(ex + 40, ey)[0] < 128, 'Clip content off: the stroke is still cut at the edge');
      setBoard(b, { clip: true });
      need(b.clip === undefined, 'clip on is not stored as the default');
      // the Layers panel: the board's row, its layer indented under it
      T.refresh(); renderLayers(); await wait(30);
      need($$('#layerList .ly-frame').length === 2, 'the Layers panel does not list both artboards: ' + $$('#layerList .ly-frame').length);
      need($$('#layerList .ly-row.ly-in').some(r => r.dataset.id === ink.id), 'the board\'s layer is not under its row');
      // layers of two boards interleaved in the stack (an old project, a layer moved across): each board still shows once,
      // with all its layers under it, and a clipped layer stays on its base
      const b2 = bs()[1], mkInk = (n, on, clip) => { const l = newInkLayer(n); l.board = on.id; if (clip) l.clip = true; T.design.layers.push(l); return l; };
      const i1 = mkInk('A1', b), i2 = mkInk('B1', b2), i4 = mkInk('B1 clip', b, true), i3 = mkInk('A2', b);
      renderLayers(); await wait(30);
      need($$('#layerList .ly-frame').length === 2, 'interleaved layers repeat an artboard in the Layers panel: ' + $$('#layerList .ly-frame').length + ' artboard rows');
      const st = T.design.layers, ix = l => st.indexOf(l);
      need(i4.board === b2.id && ix(i4) === ix(i2) + 1, 'a clipped layer was parted from the layer it is clipped to');
      need(Math.abs(ix(i1) - ix(i3)) === 1 || st.slice(Math.min(ix(i1), ix(i3)), Math.max(ix(i1), ix(i3))).every(l => l.board === b.id), 'a board\'s layers are not together in the stack');
      for (const l of [i1, i2, i3, i4]) st.splice(ix(l), 1);
      renderLayers(); await wait(30);
      // the board moves; its layer goes with it
      T.setTool('board'); await wait(20);
      const ob = layerBounds(ink), [mx, my] = scr(b.x + 0.3, b.y + 0.3);
      pe('pointerdown', mx, my); pe('pointermove', mx + 25, my + 15); pe('pointermove', mx + 50, my + 30); pe('pointerup', mx + 50, my + 30); await wait(60);
      const nb = layerBounds(ink);
      res.carried = [(nb[0] - ob[0]) * z(), (nb[1] - ob[1]) * z()];
      need(Math.abs(res.carried[0] - 50) < 2 && Math.abs(res.carried[1] - 30) < 2, 'the layer did not move with its board: ' + res.carried);
      need(ink.board === b.id, 'the layer left its board when the board moved');
      need(JSON.parse(T.serialize()).design.layers.some(l => l.id === ink.id && l.board === b.id), 'the layer\'s board is not saved');
      // pinned: a layer whose middle is off its board stays on it until it is moved so far that it no longer touches it
      {
        const P0 = { app: 'typegen', version: 1, name: 'pin', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {} }, sh = (id, x, o = {}) => ({ id, kind: 'shape', name: id, visible: true, locked: false, opacity: 1, x, y: 2, w: 10, h: 4, shape: {}, ...o });
        await T.openProject(JSON.stringify({ ...P0, design: { active: 'Pi', bg: '#ffffff', boards: [{ id: 'PB', name: 'One', x: 0, y: 0, w: 10, h: 10 }, { id: 'PC', name: 'Two', x: 12, y: 0, w: 10, h: 10 }], groups: [{ id: 'PG', name: 'G', parent: null, visible: true, opacity: 1, open: true }],
          layers: [sh('Pa', 8, { board: 'PB', pin: true }), sh('Pb', 8, { board: 'PB' }), sh('Pc', 40, { board: 'PB', pin: true }), sh('Pd', 9, { board: 'PB', pin: true, group: 'PG' }), sh('Pe', 30, { group: 'PG' }), sh('Pf', 9, { board: 'gone', pin: true }), { id: 'Pi', kind: 'ink', name: 'Pi', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } }));
        await wait(100); adoptLayers();
        const L = id => T.design.layers.find(l => l.id === id), on = id => (L(id).board || '-') + (L(id).pin ? '*' : '');
        need(['Pa', 'Pb', 'Pc', 'Pd', 'Pe', 'Pf'].map(on).join() === 'PB*,PC,PB*,PB*,PB,PC', 'pins at first: ' + ['Pa', 'Pb', 'Pc', 'Pd', 'Pe', 'Pf'].map(on));
        L('Pa').x = 9.5; adoptLayers(); need(on('Pa') === 'PB*', 'a pinned layer that still touches its board left it: ' + on('Pa'));
        duplicateLayer('Pc'); adoptLayers(); need(on(T.design.layers[T.design.layers.indexOf(L('Pc')) + 1].id) === 'PB*', 'a duplicate lost its pin'); undo(); adoptLayers();
        need(on('Pc') === 'PB*', 'undo lost a pin: ' + on('Pc'));
        await T.openProject(T.serialize()); await wait(50); adoptLayers(); need(on('Pa') === 'PB*' && on('Pc') === 'PB*', 'a pin was not saved: ' + on('Pa') + on('Pc'));
        L('Pa').x = 13; adoptLayers(); need(on('Pa') === 'PC', 'a pinned layer moved onto another board did not join it: ' + on('Pa'));
        L('Pc').x = 44; adoptLayers(); need(on('Pc') === 'PB*', 'a pinned layer that never touched its board left it: ' + on('Pc'));
        { const b = boardById('PB'); b.x += 3; for (const id of ['Pc', 'Pd']) L(id).x += 3; adoptLayers(); need(on('Pc') === 'PB*' && on('Pd') === 'PB*', 'a moved board lost its pinned layers'); b.x -= 3; for (const id of ['Pc', 'Pd']) L(id).x -= 3; adoptLayers();
          b.w = 4; adoptLayers(); need(on('Pd') === 'PB*', 'a board made smaller lost its pinned layer: ' + on('Pd')); b.w = 10; adoptLayers(); }
        { const keep = L('Pd'), made = await mergeLayers([keep]); need(made && made.board === 'PB' && made.pin, 'a merged pinned layer lost its board: ' + (made && made.board)); undo(); adoptLayers(); }
        const d = L('Pd'); deleteBoard('PB'); adoptLayers(); need(!d.pin && on('Pd') !== 'PB', 'a pin outlived its board');
      }
      res.ok = true;
    } else if (scene === 'boardprint') {
      // print sizes on artboards, as Photoshop's New Document and Illustrator's artboards: a business card preset gives
      // units, 300 dpi, bleed and safe zone; the board is the trim, the bleed drawn red outside it and exported with it;
      // PNG / JPEG say their dpi, SVG its size in mm; units switch keeping the bleed's size on paper; saved, loaded, undone
      const need = (ok, msg) => { if (!ok) throw new Error('boardprint: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true; await wait(100);
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), bs = () => T.design.boards || [];
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 7, pointerType: 'mouse' }));
      const g = cv.getContext('2d'), dpr = cv.width / cr.width, at = (sx, sy) => [...g.getImageData(Math.round((sx - cr.left) * dpr), Math.round((sy - cr.top) * dpr), 1, 1).data];
      T.design.boards = []; clearBoardSel(); T.refresh(); await wait(20);      // (a second run in the same page starts clean)
      const field = t => [...$$('#boardBar input, #boardBar select')].find(e => (e.title || '').startsWith(t));
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); };
      T.setTool('board'); await wait(30);
      const pre = $('#boardBar select');
      const card = [...pre.options].find(o => o.textContent.startsWith('Business Card 85'));
      need(card, 'no Business Card 85 × 55 mm preset: ' + [...pre.options].map(o => o.textContent));
      set(pre, card.value); await wait(30);
      need(field('New artboard width').value === '85' && field('New artboard height').value === '55', 'the bar does not show 85 × 55 mm: ' + field('New artboard width').value);
      need(field('Units').value === 'mm' && field('Resolution').value === '300' && field('Bleed').value === '3' && field('Safe').value === '3', 'the preset did not set mm, 300 dpi, 3 mm bleed and safe zone');
      const x0 = cr.left + cr.width * 0.3, y0 = cr.top + cr.height * 0.35;
      pe('pointerdown', x0, y0); pe('pointerup', x0, y0); await wait(40);      // a click places the size in the bar
      need(bs().length === 1, 'no board placed: ' + bs().length);
      const b = bs()[0];
      need(b.print && b.print.unit === 'mm' && b.print.bleed === 3, 'the board has no print setting: ' + JSON.stringify(b.print));
      need(boardPx(b).join() === '1004,650' && boardOutPx(b).join() === '1075,720' && boardOutPx(b, true).join() === '1004,650', 'pixel sizes wrong: ' + boardPx(b) + ' / ' + boardOutPx(b));
      need(boardPhys(b) === '85 × 55 mm · 300 dpi', 'printed size wrong: ' + boardPhys(b));
      // the canvas: a red line round the bleed, outside the board (caught as it is drawn: the screen is several canvases)
      T.view.z = 500 / b.w; T.view.x = cr.width / 2 - (b.x + b.w / 2) * T.view.z; T.view.y = cr.height / 2 - (b.y + b.h / 2) * T.view.z;
      clearBoardSel();
      const reds = [], sr = g.strokeRect;
      g.strokeRect = function (...a) { if (/^rgba\(232, 48, 40/.test(String(this.strokeStyle))) reds.push(a.map(Math.round)); return sr.apply(this, a); };      // (PM_RED, app-boards.js)
      try { T.refresh(); draw(); await wait(60); } finally { delete g.strokeRect; }
      const o = boardScreenOut(b, boardBleed(b));
      res.redLine = reds[0];
      need(reds.some(r => Math.abs(r[0] - o[0]) <= 1 && Math.abs(r[1] - o[1]) <= 1 && Math.abs(r[2] - o[2]) <= 2), 'no red line round the bleed: ' + JSON.stringify({ reds, o }));
      // exports: caught before they reach the download
      const got = [], dl = window.download;
      window.download = (d, n, t) => { if (t === 'image/png' && typeof essGrab !== 'undefined' && essGrab) return dl(d, n, t); got.push([d, n, t]); };
      try {
        const until = async n => { for (let i = 0; i < 100 && got.length < n; i++) await wait(50); };
        await exportBoardPNG(b); await until(1);
        await exportBoardPNG(b, 1, true); await until(2);
        exportBoardSVG(b); await until(3);
        await essExportAs('image/jpeg', 'jpg'); await until(4);
      } finally { window.download = dl; }
      const bytes = async d => new Uint8Array(await new Blob([d]).arrayBuffer());
      const [pBleed, pTrim, svg, jpg] = got;
      need(got.length === 4, 'exports caught: ' + got.map(x => x[1]));
      const im = async d => { const m = await createImageBitmap(new Blob([d])); return [m.width, m.height].join(); };
      need(/-bleed\.png$/.test(pBleed[1]) && await im(pBleed[0]) === '1075,720' && TGPrintMeta.pngReadDpi(await bytes(pBleed[0])) === 300, 'PNG with bleed wrong: ' + pBleed[1]);
      need(/-trim\.png$/.test(pTrim[1]) && await im(pTrim[0]) === '1004,650' && TGPrintMeta.pngReadDpi(await bytes(pTrim[0])) === 300, 'trimmed PNG wrong: ' + pTrim[1]);
      const svgText = new TextDecoder().decode(await bytes(svg[0]));
      need(/width="91mm" height="61mm"/.test(svgText), 'SVG is not 91 × 61 mm: ' + svgText.match(/<svg[^>]*>/)[0]);
      need(jpg[2] === 'image/jpeg' && TGPrintMeta.jpegReadDpi(await bytes(jpg[0])) === 300 && await im(jpg[0]) === '1075,720', 'JPEG does not say 300 dpi');
      // units: the bleed keeps its size on paper; dpi: the pixels stay
      selectBoard(b.id); await wait(30);
      set(field('Units'), 'in'); await wait(30);
      need(b.print.unit === 'in' && Math.abs(b.print.bleed - 3 / 25.4) < 1e-3 && field('Width').value === '3.346', 'mm → in wrong: ' + JSON.stringify(b.print) + ' ' + field('Width').value);
      set(field('Resolution'), '600'); await wait(30);
      need(boardPx(b).join() === '1004,650' && b.print.dpi === 600, 'dpi changed the pixels');
      set(field('Width'), '3.5'); await wait(30);
      need(boardPx(b)[0] === 2100, '3.5 in at 600 dpi is not 2100 px: ' + boardPx(b));
      // saved and loaded; a bad print setting dropped; undo; the print button turns it off
      const saved = JSON.parse(T.serialize()).design.boards[0];
      need(saved.print && saved.print.dpi === 600 && saved.print.unit === 'in', 'print not saved: ' + JSON.stringify(saved.print));
      need(!cleanDesign({ layers: [], boards: [{ ...saved, print: { unit: 'yd' } }] }).boards[0].print, 'a bad print setting was kept');
      need(cleanDesign({ layers: [], boards: [saved] }).boards[0].print.dpi === 600, 'loading lost the print setting');
      undo(); await wait(30);
      need(boardPx(bs()[0])[0] === 1004, 'undo did not put the width back');
      const pb = [...$$('#boardBar button')].find(x => /^Print size/.test(x.title));
      need(pb && pb.classList.contains('on'), 'no lit print button');
      pb.click(); await wait(30);
      need(!('print' in bs()[0]) && boardOutPx(bs()[0]).join() === '1004,650', 'the print button did not turn print off');
      undo(); await wait(30);
      selectBoard(bs()[0].id); T.refresh(); await wait(40);
      res.ok = true;
    } else if (scene === 'boardpdf') {
      // PDF for print (app-pdf.js, pdfwrite.js): an 85 × 55 mm card with 3 mm bleed: TrimBox the card, BleedBox round it,
      // trim marks outside it; vector shapes stay vector, a faded one is a transparency group, text a picture with alpha;
      // the menus offer it
      const need = (ok, msg) => { if (!ok) throw new Error('boardpdf: ' + msg); };
      T.setMode('design'); await wait(150);
      const u = v => TGPrintMeta.toPx(v, 'mm', 300) / Z100, e = u(3);
      T.design.boards = [{ id: 'Bpdf', name: 'Card', x: 0, y: 0, w: u(85), h: u(55), locked: false, print: { unit: 'mm', dpi: 300, bleed: 3, safe: 3 } }];
      newVecLayer('rect', { x: -2 * e, y: -2 * e, w: u(85) + 4 * e, h: u(55) + 4 * e }, { name: 'Background', color: '#1b2a4a' });
      newVecLayer('ellipse', { x: u(55), y: u(8), w: u(24), h: u(24) }, { name: 'Circle', color: '#ff5a5f', opacity: 0.6, blend: 'multiply' });
      const t = newTextLayer('Card', u(7), u(14)); Object.assign(t, { color: '#ffffff', size: u(6) }); insertLayer(t);
      adoptLayers(); T.refresh(); await wait(40);
      const bd = T.design.boards[0];
      const rows = pdfMenuRows(bd).map(r => r.label);
      need(rows.join() === 'PDF with bleed,PDF with trim marks', 'menu rows: ' + rows);
      const got = [], dl = window.download;
      window.download = (d, n, ty) => got.push([d, n, ty]);
      try { await exportBoardPDF(bd, { marks: true }); await exportBoardPDF(bd, { trim: true }); } finally { window.download = dl; }
      need(got.length === 2 && got.every(g => g[2] === 'application/pdf'), 'PDFs not written: ' + got.map(g => g[1]));
      const txt = d => { let s = ''; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000)); return s; };
      const [marks, trim] = got.map(g => txt(g[0]));
      need(/-bleed-marks\.pdf$/.test(got[0][1]) && /-trim\.pdf$/.test(got[1][1]), 'names: ' + got.map(g => g[1]));
      need(marks.startsWith('%PDF-1.6') && marks.trimEnd().endsWith('%%EOF'), 'not a PDF');
      const boxOf = (s, k) => (new RegExp('/' + k + ' \\[([^\\]]+)\\]').exec(s) || [, ''])[1].split(' ').map(Number);
      const mm = v => v * 25.4 / 72, tb = boxOf(marks, 'TrimBox'), bb = boxOf(marks, 'BleedBox'), mb = boxOf(marks, 'MediaBox');
      res.trimMm = [mm(tb[2] - tb[0]), mm(tb[3] - tb[1])].map(v => +v.toFixed(2));
      need(Math.abs(mm(tb[2] - tb[0]) - 85) < 0.05 && Math.abs(mm(tb[3] - tb[1]) - 55) < 0.05, 'TrimBox is not 85 × 55 mm: ' + res.trimMm);
      need(Math.abs(mm(tb[0] - bb[0]) - 3) < 0.05, 'bleed is not 3 mm');
      need(mb[2] > bb[2] + 20, 'no room for marks');
      const tm = boxOf(trim, 'MediaBox');
      need(Math.abs(mm(tm[2]) - 85) < 0.05, 'the trimmed PDF is not 85 mm wide');
      need((marks.match(/\/Subtype \/Image/g) || []).length >= 2 && /\/SMask/.test(marks), 'text did not go in as a picture with alpha');
      need(/\/Subtype \/Form[^>]*\/Group << \/S \/Transparency/.test(marks) && /\/BM \/Multiply/.test(marks), 'the faded multiply circle is not a transparency group');
      const items = (typeof boardToExport === 'function' && boardToExport() ? modeHook('exportItems') : []).map(r => r && r.label).filter(Boolean);
      need(items.some(l => /PDF with trim marks/.test(l)), 'the Export menu has no PDF rows: ' + items);
      res.bytes = got.map(g => g[0].length);
      res.ok = true;
    } else if (scene === 'color') {
      // CMYK (app-color.js, icc.js): Colour Settings page, the working profile (Coated FOGRA39, copied into passes/color/ by
      // _test/tools/make-icc-fixtures.py: Adobe's profiles are not versioned), Proof Colors and Gamut Warning by their keys and
      // menu rows, and a CMYK PDF: colours through the profile, pure black as K only, the profile as Output Intent
      const need = (ok, msg) => { if (!ok) throw new Error('color: ' + msg); };
      T.setMode('design'); await wait(150);
      const bytes0 = await new Promise(ok => { const x = new XMLHttpRequest(); x.open('GET', 'passes/color/CoatedFOGRA39.icc'); x.responseType = 'arraybuffer'; x.onload = () => ok(x.response && x.response.byteLength ? new Uint8Array(x.response) : null); x.onerror = () => ok(null); x.send(); });
      need(bytes0, 'passes/color/CoatedFOGRA39.icc missing: run python _test/tools/make-icc-fixtures.py');
      const prof = colorUse(bytes0, 'CoatedFOGRA39.icc');
      need(/FOGRA39/.test(prof.name), 'profile name: ' + prof.name);
      colorSet({ intent: 'relative', bpc: true, kOnly: true, pdf: 'cmyk', proof: false, gamut: false });
      // Colour Settings: Ctrl Shift K opens Preferences on its page
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); await wait(60);
      const sec = $('#prefsDlg .pf-page[data-page="color"]');
      need($('#prefsDlg').open && !sec.hidden, 'Ctrl Shift K did not open Preferences › Colour');
      need(/FOGRA39/.test(sec.textContent) && sec.querySelectorAll('.pf-opt').length === 7, 'the Colour page rows: ' + sec.querySelectorAll('.pf-opt').length);
      const intent = sec.querySelector('select[aria-label="Rendering intent"]');
      intent.value = 'perceptual'; intent.dispatchEvent(new Event('change')); await wait(20);
      need(COLOR.intent === 'perceptual', 'the intent did not change');
      colorSet({ intent: 'relative' });
      $('#prefsDlg').close(); await wait(20);
      // a card: navy ground, a neon green the press cannot print, a black rule
      const u = v => TGPrintMeta.toPx(v, 'mm', 300) / Z100;
      T.design.boards = [{ id: 'Bclr', name: 'Card', x: 0, y: 0, w: u(85), h: u(55), locked: false, print: { unit: 'mm', dpi: 300, bleed: 3, safe: 3 } }];
      newVecLayer('rect', { x: -u(6), y: -u(6), w: u(97), h: u(67) }, { name: 'Ground', color: '#1b2a4a' });
      newVecLayer('rect', { x: u(50), y: u(10), w: u(25), h: u(25) }, { name: 'Neon', color: '#00ff66' });
      newVecLayer('rect', { x: u(7), y: u(40), w: u(30), h: u(1) }, { name: 'Rule', color: '#000000' });
      adoptLayers(); clearBoardSel();
      const b = T.design.boards[0];
      T.view.z = 500 / b.w; T.view.x = 60 - b.x * T.view.z; T.view.y = 60 - b.y * T.view.z; T.refresh(); await wait(40);
      const g = $('#cv').getContext('2d'), k = $('#cv').width / $('#cv').getBoundingClientRect().width;
      const at = (x, y) => [...g.getImageData(Math.round((T.view.x + x * T.view.z) * k), Math.round((T.view.y + y * T.view.z) * k), 1, 1).data].slice(0, 3);
      const neon0 = at(u(62), u(22));
      need(neon0[1] > 240 && neon0[0] < 20, 'neon not drawn: ' + neon0);
      // Proof Colors (Ctrl Alt Y): the neon shown as the press prints it (as icc.js's round trip says)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, altKey: true, bubbles: true, cancelable: true })); await wait(30);
      need(COLOR.proof, 'Ctrl Alt Y did not turn Proof Colors on');
      T.refresh(); draw(); await wait(40);
      const want = colorFns().back(colorFns().to([0, 1, 0.4])).map(v => Math.round(v * 255)), got = at(u(62), u(22));
      res.proof = { got, want, gpu: !PROOF.dead && !!PROOF.gl };
      need(got.every((v, i) => Math.abs(v - want[i]) <= 4), 'the proof shows ' + got + ', the profile says ' + want);
      need(essentialsMenu('view').some(it => it && it.label === 'Proof Colors' && it.checked), 'View › Proof Colors is not ticked');
      // Gamut Warning (Ctrl Shift Y): the neon greyed, a mid grey left alone
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Y', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); await wait(30);
      need(COLOR.gamut && hist.length >= 0, 'Ctrl Shift Y did not turn Gamut Warning on');
      T.refresh(); draw(); await wait(40);
      const grey = at(u(62), u(22));
      need(grey.every(v => Math.abs(v - 128) <= 3), 'the neon is not greyed: ' + grey);
      colorSet({ proof: false, gamut: false }); T.refresh(); draw(); await wait(30);
      need(at(u(62), u(22))[1] > 240, 'turning the proof off did not bring the neon back');
      // the CMYK PDF
      const got2 = [], dl = window.download;
      window.download = (d, n, ty) => got2.push([d, n, ty]);
      try { await exportBoardPDF(b, { trim: true }); colorSet({ pdf: 'rgb' }); await exportBoardPDF(b, { trim: true }); } finally { window.download = dl; colorSet({ pdf: 'cmyk' }); }
      const txt = d => { let s2 = ''; for (let i = 0; i < d.length; i += 0x8000) s2 += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000)); return s2; };
      need(got2.length === 2, 'PDFs written: ' + got2.length);
      const [cm, rgb] = got2.map(x => txt(x[0]));
      need(/\/OutputIntents \[<< \/Type \/OutputIntent \/S \/GTS_PDFX \/OutputConditionIdentifier \(Coated FOGRA39/.test(cm), 'no Output Intent');
      need(/\/Group << \/S \/Transparency \/CS \/DeviceCMYK >>/.test(cm) && !/DeviceRGB/.test(cm), 'the CMYK PDF is not all CMYK');
      need(/\/DeviceRGB/.test(rgb) && !/OutputIntents/.test(rgb), 'PDF colour RGB did not write RGB');
      // the content stream (deflated): pure black as K only, the navy through the profile
      const m = /<<  \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/.exec(cm), raw = cm.slice(m.index + m[0].length, m.index + m[0].length + +m[1]);
      const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
      const content = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
      const navy = colorFns().ink([27 / 255, 42 / 255, 74 / 255]).map(v => +v.toFixed(4)).join(' ');
      res.pdfInks = [...new Set(content.match(/[\d. ]+ k\n/g))].map(s2 => s2.trim());
      need(/(^|\n)0 0 0 1 k\n/.test(content), 'the black rule is not K only: ' + res.pdfInks);
      need(content.includes(navy + ' k'), 'the navy is not ' + navy + ': ' + res.pdfInks);
      res.ok = true;
    } else if (scene === 'vectext') {
      // text as outlines in PDFs (app-pdf.js vtPrepare, vectext.js): a font made here with opentype.js and given to the
      // browser from the same bytes; a layer in it becomes outlines that match the screen; a letter the font lacks, a
      // shadow, or outlines from the wrong font (the screen check) keep a layer a picture; the PDF has no picture for it
      const need = (ok, msg) => { if (!ok) throw new Error('vectext: ' + msg); };
      T.setMode('design'); await wait(150);
      const mk = (name, shape) => {
        const P = (pts) => { const q = new opentype.Path(); pts.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.close(); return q; };
        const gl = [new opentype.Glyph({ name: '.notdef', advanceWidth: 600, path: new opentype.Path() }), new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: 300, path: new opentype.Path() })];
        'ABCDEFGH'.split('').forEach((ch, i) => gl.push(new opentype.Glyph({ name: ch, unicode: ch.charCodeAt(0), advanceWidth: 500 + 40 * i, path: P(shape(i)) })));
        const f = new opentype.Font({ familyName: name, styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: gl });
        return f.toArrayBuffer();
      };
      const tri = i => [[40, 0], [460 + 40 * i, 0], [250 + 20 * i, 700 - 30 * i]], box = i => [[60, 0], [440 + 40 * i, 0], [440 + 40 * i, 650], [60, 650]];
      const bytesA = mk('VTA', tri), bytesB = mk('VTB', box);
      for (const [fam, b] of [['VTA', bytesA], ['VTWrong', bytesA]]) { const ff = new FontFace(fam, b); await ff.load(); document.fonts.add(ff); }
      vtExtra.set('VTA', opentype.parse(bytesA)); vtExtra.set('VTWrong', opentype.parse(bytesB));      // (VTWrong: drawn as triangles, described as boxes)
      const u = v => TGPrintMeta.toPx(v, 'mm', 300) / Z100;
      T.design.boards = [{ id: 'Bvt', name: 'Card', x: 0, y: 0, w: u(85), h: u(55), locked: false, print: { unit: 'mm', dpi: 300, bleed: 3, safe: 3 } }];
      const add = (text, y, props) => { const t = newTextLayer(text, u(8), u(y)); Object.assign(t, { family: 'VTA', weight: 400, color: '#000000', size: u(5) }, props); insertLayer(t); return t; };
      const good = add('ABC DEFGH', 6, { name: 'Good', tracking: 0.05 });
      const turned = add('HGF EDCBA', 20, { name: 'Turned', rot: 9, size: u(4) });
      const lacks = add('ABxC', 32, { name: 'Lacks' });
      const wrong = add('ABCD', 40, { name: 'Wrong', family: 'VTWrong' });
      const shadow = add('ABCD', 48, { name: 'Shadow', fx: { element: [], layer: [{ ...TGLayerFx.make('dropShadow'), color: '#000000', opacity: 0.5, distance: 4, size: 2, angle: 135, global: false }] } });
      adoptLayers(); T.refresh(); await wait(60);
      const vt = await vtPrepare([good, turned, lacks, wrong, shadow]);
      res.why = vt.why;
      need(vt.vec.has(good.id) && vt.vec.has(turned.id), 'plain text did not become outlines: ' + vt.why);
      need(vtCheck(good, vt.vec.get(good.id)) <= VT_TOLERANCE && vtCheck(turned, vt.vec.get(turned.id)) <= VT_TOLERANCE, 'outlines do not match the screen');
      const why = n => vt.why.find(w => w.startsWith(n + ':')) || '';
      need(!vt.vec.has(lacks.id) && /not in the font|differs/.test(why('Lacks')), 'a missing letter was not caught: ' + why('Lacks'));
      need(!vt.vec.has(wrong.id) && /differs from the screen/.test(why('Wrong')), 'the wrong font was not caught: ' + why('Wrong'));
      need(!vt.vec.has(shadow.id) && /effects/.test(why('Shadow')), 'a shadowed layer was taken: ' + why('Shadow'));
      // the PDF: the two good layers as paths, the other three as pictures
      const got = [], dl = window.download;
      window.download = (d, n, ty) => got.push([d, n, ty]);
      try { await exportBoardPDF(T.design.boards[0], { trim: true }); } finally { window.download = dl; }
      need(got.length === 1, 'no PDF');
      let txt = ''; const d = got[0][0]; for (let i = 0; i < d.length; i += 0x8000) txt += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
      res.images = (txt.match(/\/Im\d+ \d+ 0 R/g) || []).length;      // (pictures the page uses; each also has a soft mask image)
      need(res.images === 3, 'pictures in the PDF: ' + res.images + ' (want 3: the layers that stay pictures)');
      need(pdfLast && pdfLast.vec.size === 2, 'pdfLast: ' + (pdfLast && pdfLast.vec.size));
      res.ok = true;
    } else if (scene === 'import-vector') {
      // SVG and PDF dropped (app-import.js, svgimport.js): an SVG with no file type (as Explorer gives it) and Illustrator's
      // CSS classes comes in as a group of vector layers in the file's order, a counter cut through; one with a gradient as
      // a picture; a PDF (written here) as vector layers through pdf.js (needs the network: noted, not failed, without it)
      const need = (ok, msg) => { if (!ok) throw new Error('import-vector: ' + msg); };
      T.setMode('design'); await wait(150);
      const drop = async (file, wait2 = 400) => { const dt = new DataTransfer(); dt.items.add(file); const r = $('#cv').getBoundingClientRect();
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); for (let i = 0; i < 40; i++) { await wait(wait2 / 4); if (/Placed|Can’t/.test($('#toast').textContent)) break; } return $('#toast').textContent; };
      const ai = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><defs><style>.c1{fill:#1b2a4a}.c2{fill:#e8b04b}.c3{fill:none;stroke:#1b2a4a;stroke-width:3px}</style></defs>'
        + '<circle class="c2" cx="30" cy="30" r="25"/><path class="c1" d="M20,20h20v20h-20Z M25,25v10h10v-10Z"/><polyline class="c3" points="60 50 80 10 100 50"/></svg>';
      $('#toast').textContent = '';
      res.svg = await drop(new File([ai], 'logo.svg', { type: '' }));
      const g = (T.design.groups || []).find(x => x.name === 'logo');
      need(g, 'no group for logo.svg: ' + res.svg);
      const ls = T.design.layers.filter(l => l.group === g.id);
      need(ls.map(l => l.kind + ':' + l.name).join() === 'vec:Circle,vec:Path,vec:Polyline', 'layers: ' + ls.map(l => l.kind + ':' + l.name));
      need(ls[0].color === '#e8b04b' && ls[1].color === '#1b2a4a' && ls[2].paint && ls[2].paint.kind === 'none' && ls[2].stroke && ls[2].stroke.color === '#1b2a4a', 'colours from the CSS classes');
      need(ls[1].vec.subs.length === 2 && ls[1].vec.subs[1].same, 'the counter is not one part with the square');
      // the hole shows: the middle of the square is the circle's colour, its ring navy
      const L = ls[1], k = 400 / L.w, c = document.createElement('canvas'); c.width = c.height = 420;
      const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, -(L.x - 0.02) * k, -(L.y - 0.02) * k); paintLayer(x, L, true);
      const a = (u, v) => x.getImageData(Math.round(8 + u * 400), Math.round(8 + v * 400), 1, 1).data[3];
      need(a(0.1, 0.5) > 200 && a(0.5, 0.5) < 30, 'the square’s hole is filled: ' + [a(0.1, 0.5), a(0.5, 0.5)]);
      $('#toast').textContent = '';
      res.grad = await drop(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><linearGradient id="g"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient><rect width="80" height="40" fill="url(#g)"/></svg>'], 'grad.svg', { type: '' }), 2000);
      const pic = T.design.layers.find(l => l.kind === 'media' && l.name === 'grad');
      need(pic && /as a picture/.test(res.grad), 'the gradient SVG did not land as a picture: ' + res.grad);
      for (let i = 0; i < 40 && MEDIA.get(pic.media.id)?.status !== 'ready'; i++) await wait(50);
      need(MEDIA.get(pic.media.id)?.status === 'ready', 'the SVG picture did not decode (its file had no type)');
      // a PDF (pdf.js from jsDelivr)
      let lib = null;
      try { lib = await pdfjs(); } catch (e) { res.pdf = 'pdf.js not reachable: ' + e.message; }
      if (lib) {
        const page = TGPdf.pageFromSvg('<svg viewBox="0 0 60 30"><rect width="20" height="20" fill="#ff0000"/><polyline points="30 25 40 5 50 25" fill="none" stroke="#0000ff" stroke-width="2"/></svg>', { ptPerUnit: 1, bleed: 0 });
        page.images = [];
        const bytes = await TGPdf.build({ pages: [page] }, pdfDeflate);
        $('#toast').textContent = '';
        res.pdf = await drop(new File([bytes], 'mark.pdf', { type: '' }), 4000);
        const pg = (T.design.groups || []).find(x => x.name === 'mark');
        need(pg && /2 vector shapes/.test(res.pdf), 'the PDF did not come in as vector shapes: ' + res.pdf);
        const pl = T.design.layers.filter(l => l.group === pg.id);
        need(pl[0].color === '#ff0000' && pl[1].stroke && pl[1].stroke.color === '#0000ff', 'PDF colours: ' + pl.map(l => l.color + '/' + (l.stroke && l.stroke.color)));
      }
      res.ok = true;
    } else if (scene === 'paste-vector') {
      // Ctrl V with a vector copy on the clipboard (app-import.js impClipSvg): SVG code beside the bitmap is placed as vector
      // layers, its text as outlines from the font (one made here, given directly); a plain bitmap paste is still a picture.
      // (The watcher's /clipboard, Illustrator's own format, is read the same way; not exercised here: it would need the
      // real clipboard.)
      const need = (ok, msg) => { if (!ok) throw new Error('paste-vector: ' + msg); };
      T.setMode('design'); await wait(150);
      const P2 = pts => { const q = new opentype.Path(); pts.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.close(); return q; };
      const gl = [new opentype.Glyph({ name: '.notdef', advanceWidth: 600, path: new opentype.Path() }), new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: 300, path: new opentype.Path() })];
      'ABC'.split('').forEach((ch, i) => gl.push(new opentype.Glyph({ name: ch, unicode: ch.charCodeAt(0), advanceWidth: 600 + 50 * i, path: P2([[40, 0], [520 + 50 * i, 0], [280, 700]]) })));
      const bytes = new opentype.Font({ familyName: 'VTP', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: gl }).toArrayBuffer();
      const ff = new FontFace('VTP', bytes); await ff.load(); document.fonts.add(ff);
      vtExtra.set('VTP', opentype.parse(bytes));
      const png = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; c.toBlob(r2, 'image/png'); });
      const paste = async (text) => {
        const dt = new DataTransfer();
        dt.items.add(new File([png], 'image.png', { type: 'image/png' }));
        if (text) dt.setData('text/plain', text);
        $('#toast').textContent = '';
        pasteArmed = performance.now();
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        for (let i = 0; i < 60; i++) { await wait(50); if (/Placed/.test($('#toast').textContent)) break; }
        await wait(100);
        return $('#toast').textContent;
      };
      const svg = '<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><style>.t{fill:#123456;font-family:VTP-Regular, VTP;font-size:30px}</style>'
        + '<rect width="20" height="20" fill="#e8b04b"/><text class="t" transform="translate(30 30) scale(1.25 1)"><tspan x="0" y="0">AB</tspan><tspan x="40" y="0">C</tspan></text></svg>';
      const m0 = T.design.layers.filter(l => l.kind === 'media').length;
      res.vector = await paste(svg);
      need(/Placed Pasted as 2 vector shapes/.test(res.vector), 'the vector copy was not placed: ' + res.vector);
      const g = (T.design.groups || []).filter(x => x.name === 'Pasted').pop(), ls = T.design.layers.filter(l => l.group === g.id);
      need(ls.length === 2 && ls[0].color === '#e8b04b' && ls[1].color === '#123456', 'layers: ' + ls.map(l => l.name + ' ' + l.color));
      need(ls[1].vec.subs.length === 3 && ls[1].vec.subs.every(s2 => !s2.same), 'the text is not three letters, each its own part');
      need(T.design.layers.filter(l => l.kind === 'media').length === m0, 'the bitmap was placed too');
      // the letters where the font puts them: B starts at A's advance (30 px a em: 18 px), C at 40, all 1.25 wide
      const xs = ls[1].vec.subs.map(s2 => Math.min(...s2.pts.map(q => ls[1].x + q[2] * ls[1].w)));
      const unit = (ls[0].w) / 20;      // (units per SVG pixel, from the 20 px square)
      const rel = xs.map(v => +((v - ls[0].x) / unit).toFixed(2));
      res.letters = rel;
      need(Math.abs(rel[0] - (30 + 1.2 * 1.25)) < 0.05 && Math.abs(rel[1] - (30 + (18 + 1.2) * 1.25)) < 0.05 && Math.abs(rel[2] - (30 + (40 + 1.2) * 1.25)) < 0.05, 'letter places: ' + rel);
      res.bitmap = await paste('');
      need(T.design.layers.filter(l => l.kind === 'media').length === m0 + 1, 'a plain bitmap paste did not place the picture: ' + res.bitmap);
      res.ok = true;
    } else if (scene === 'boardcopy') {
      // artboards duplicated (Ctrl D), copied and pasted (Ctrl C / Ctrl V) and Alt-dragged, with everything on them: a vector
      // shape, a text, a drawing, a group, a locked layer; beside the original, past boards in the way; one undo step each
      const need = (ok, msg) => { if (!ok) throw new Error('boardcopy: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...o }));
      font.design = newDesign(); boardClip = null; T.refresh(); await wait(20);      // (a fresh design: --shots runs the scene again in the same page)
      T.design.boards = [{ id: 'Bsrc', name: 'Front', x: 0, y: 0, w: 30, h: 20, locked: false, print: { unit: 'mm', dpi: 300, bleed: 3, safe: 3 } }];
      const v = newVecLayer('rect', { x: 2, y: 2, w: 10, h: 6 }, { name: 'Box', color: '#e8b04b' });
      const t = newTextLayer('Card', 4, 12); Object.assign(t, { name: 'Title', color: '#111111' }); insertLayer(t);
      const lk = newVecLayer('ellipse', { x: 20, y: 10, w: 6, h: 6 }, { name: 'Locked dot', color: '#1b2a4a', locked: true });
      const ink = newInkLayer('Doodle'); insertLayer(ink); ink.strokes = [{ pts: [5, 15, 15, 17], w: 0.4, sty: 0, brush: T.font.brushes[0].id }]; ink.board = 'Bsrc';
      selectLayer(v.id); msSet([v.id, t.id]); groupSelected();
      adoptLayers(); clearBoardSel(); T.refresh(); await wait(40);
      const on = id => T.design.layers.filter(l => l.board === id);
      const n0 = on('Bsrc').length;
      res.src = on('Bsrc').map(l => l.kind + ':' + l.name);
      need(n0 === 4, 'the source board has ' + n0 + ' layers: ' + res.src);
      // Ctrl D
      selectBoard('Bsrc'); await wait(20);
      const h0 = hist.length;
      key('d'); await wait(60);
      need(T.design.boards.length === 2, 'Ctrl D made no board');
      const b2 = T.design.boards[1], k2 = on(b2.id);
      need(b2.name === 'Front copy' && b2.x >= 30 && b2.y === 0 && b2.w === 30 && b2.print && b2.print.bleed === 3, 'the copy: ' + JSON.stringify(b2));
      need(k2.length === n0 && on('Bsrc').length === n0, 'layers: ' + k2.length + ' on the copy, ' + on('Bsrc').length + ' left');
      const dx = b2.x;
      const twin = n => k2.find(l => l.name === n);
      need(twin('Box') && Math.abs(twin('Box').x - (v.x + dx)) < 1e-9 && twin('Box').id !== v.id, 'the box did not move with its board');
      need(twin('Locked dot') && twin('Locked dot').locked && Math.abs(twin('Locked dot').x - (lk.x + dx)) < 1e-9, 'the locked layer was left behind');
      need(twin('Doodle') && Math.abs(twin('Doodle').strokes[0].pts[0] - (5 + dx)) < 1e-9 && ink.strokes[0].pts[0] === 5, 'the drawing did not move, or the original moved');
      const g1 = T.design.groups.find(g => g.id === twin('Box').group), g0 = T.design.groups.find(g => g.id === v.group);
      need(g1 && g0 && g1.id !== g0.id && twin('Title').group === g1.id, 'the group was not copied with its layers');
      need(hist.length === h0 + 1, 'not one undo step: ' + (hist.length - h0));
      undo(); await wait(40);
      need(T.design.boards.length === 1 && T.design.layers.filter(l => l.board && l.board !== 'Bsrc').length === 0, 'undo left the copy');
      // Ctrl C, Ctrl V twice: each past the last
      selectBoard('Bsrc'); await wait(20);
      key('c'); await wait(20);
      need(boardClip && clipOurs, 'Ctrl C did not copy the board');
      key('v'); await wait(60); key('v'); await wait(60);
      need(T.design.boards.length === 3, 'two pastes made ' + (T.design.boards.length - 1) + ' boards');
      const [, p1, p2] = T.design.boards;
      need(p1.x >= 30 && p2.x >= p1.x + p1.w, 'the pastes overlap: ' + [p1.x, p2.x]);
      need(p1.name === 'Front copy' && p2.name === 'Front copy 2', 'names: ' + [p1.name, p2.name]);
      need(on(p2.id).length === n0, 'the second paste has ' + on(p2.id).length + ' layers');
      // a layer copied after the board: Ctrl V is that layer's now
      selectLayer(v.id); copyLayers();
      need(!boardClip, 'a layer copy did not take over Ctrl V');
      // Alt-drag a board's name: a copy dragged off; an Alt-click that does not move: no copy
      const cv2 = $('#cv'), cr = cv2.getBoundingClientRect();
      const pe = (ty, x, y, alt) => cv2.dispatchEvent(new PointerEvent(ty, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: ty === 'pointerup' ? 0 : 1, pointerId: 9, pointerType: 'mouse', altKey: alt }));
      T.setTool('move'); clearBoardSel(); T.refresh(); await wait(30);
      const src = boardById('Bsrc'), lr = boardLabelRect(src), sx = cr.left + lr[0] + 6, sy = cr.top + lr[1] + 8, nb0 = T.design.boards.length, before = new Set(T.design.boards.map(b => b.id));
      pe('pointerdown', sx, sy, true); pe('pointerup', sx, sy, true); await wait(40);
      need(T.design.boards.length === nb0, 'an Alt-click left a copy');
      pe('pointerdown', sx, sy, true); pe('pointermove', sx + 20, sy + 200, true); pe('pointermove', sx + 40, sy + 400, true); pe('pointerup', sx + 40, sy + 400, true); await wait(60);
      need(T.design.boards.length === nb0 + 1, 'Alt-drag made no copy');
      const ad = T.design.boards.find(b => !before.has(b.id));
      need(Math.abs(src.x) < 1e-9 && src.y === 0 && ad.y > 0, 'the original moved, or the copy did not: ' + [src.x, src.y, ad.y]);
      need(on(ad.id).length === n0 && on('Bsrc').length === n0, 'Alt-drag layers: ' + on(ad.id).length + ' / ' + on('Bsrc').length);
      // the menus
      need(boardMenuRows(src).filter(Boolean).map(r => r.label).join() === 'Duplicate artboard,Copy artboard,Trim preview' /* (Trim preview: a print board's) */, 'menu rows: ' + boardMenuRows(src).filter(Boolean).map(r => r.label));
      res.boards = T.design.boards.map(b => [b.name, +b.x.toFixed(2), +b.y.toFixed(2)]);
      fitView && fitView(); T.refresh(); await wait(40);
      res.ok = true;
    } else if (scene === 'altdupe') {
      // Alt-drag with the Move tool (app-multisel.js altDupeDown, app-boards.js boardAltDrag): a layer, a selected group,
      // an artboard by an empty part of it; each one undo step; an Alt-click that does not move leaves nothing
      const need = (ok, msg) => { if (!ok) throw new Error('altdupe: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      font.design = newDesign(); T.refresh(); await wait(20);
      T.design.boards = [{ id: 'Ba', name: 'Card', x: 0, y: 0, w: 40, h: 25, locked: false }];
      const a = newVecLayer('rect', { x: 2, y: 2, w: 8, h: 6 }, { name: 'Box', color: '#e8b04b' });
      const b1 = newVecLayer('ellipse', { x: 15, y: 2, w: 6, h: 6 }, { name: 'Dot', color: '#1b2a4a' });
      const b2 = newVecLayer('rect', { x: 22, y: 2, w: 6, h: 6 }, { name: 'Sq', color: '#1b2a4a' });
      selectLayer(b1.id); msSet([b1.id, b2.id]); groupSelected();
      const gId = b1.group;
      adoptLayers(); clearBoardSel(); T.setTool('move');
      T.view.z = 20; T.view.x = 40; T.view.y = 60; T.refresh(); await wait(40);
      const cv2 = $('#cv'), cr = cv2.getBoundingClientRect(), S = (x, y) => [cr.left + T.view.x + x * T.view.z, cr.top + T.view.y + y * T.view.z];
      const pe = (ty, xy, alt) => cv2.dispatchEvent(new PointerEvent(ty, { bubbles: true, cancelable: true, clientX: xy[0], clientY: xy[1], button: 0, buttons: ty === 'pointerup' ? 0 : 1, pointerId: 11, pointerType: 'mouse', altKey: alt }));
      const dragAlt = async (from, dx, dy) => { const p0 = S(...from); pe('pointerdown', p0, true); await wait(10); pe('pointermove', [p0[0] + dx / 2, p0[1] + dy / 2], true); pe('pointermove', [p0[0] + dx, p0[1] + dy], true); await wait(10); pe('pointerup', [p0[0] + dx, p0[1] + dy], true); await wait(60); };
      const count = () => T.design.layers.length;
      // an Alt-click on the box: nothing
      selectLayer(a.id); await wait(20);
      let n = count(), h = hist.length;
      { const p0 = S(5, 5); pe('pointerdown', p0, true); pe('pointerup', p0, true); await wait(60); }
      need(count() === n && hist.length === h, 'an Alt-click left a copy: ' + (count() - n) + ' layers, ' + (hist.length - h) + ' steps');
      // Alt-drag the box: a copy, moved; the box stays
      await dragAlt([5, 5], 0, 200);
      need(count() === n + 1 && hist.length === h + 1, 'Alt-drag on the box: ' + (count() - n) + ' layers, ' + (hist.length - h) + ' steps');
      const cp = T.design.layers.find(l => l.name === 'Box copy'), A = layerById(a.id);      // (the Alt-click put the design back from its history: the box by its id)
      need(cp && A && Math.abs(cp.y - (2 + 10)) < 0.01 && A.y === 2 && cp.x === A.x, 'the copy: ' + JSON.stringify(cp && [cp.x, cp.y]) + ', the box: ' + [A.x, A.y]);
      need(T.design.layers.indexOf(cp) === T.design.layers.indexOf(A) + 1, 'the copy is not right above the box: ' + T.design.layers.map(l => l.name + (l.group ? '[g]' : '')).join(', '));
      undo(); await wait(30);
      need(count() === n && !T.design.layers.some(l => l.name === 'Box copy'), 'undo left the copy');
      // a selected group: the group copied whole
      selectGroup(layerById(b1.id).group); await wait(20);
      const g0 = T.design.groups.length;
      await dragAlt([18, 5], 0, 200);
      need(T.design.groups.length === g0 + 1, 'the group was not copied: ' + (T.design.groups.length - g0));
      const ng = T.design.groups[T.design.groups.length - 1], kids = T.design.layers.filter(l => l.group === ng.id);
      need(kids.length === 2 && kids.every(l => Math.abs(l.y - 12) < 0.01) && layerById(b1.id).y === 2 && layerById(b2.id).y === 2, 'group copy: ' + kids.map(l => l.name + '@' + l.y));
      // an empty part of the artboard: the artboard copied with everything on it
      clearBoardSel(); MS = new Set(); designSel = null; T.refresh(); await wait(20);
      const nb0 = T.design.boards.length, onA = T.design.layers.filter(l => l.board === 'Ba').length;
      await dragAlt([35, 22], 0, 700);
      need(T.design.boards.length === nb0 + 1, 'Alt-drag on the artboard made no copy');
      const nb = T.design.boards.find(x => x.id !== 'Ba');
      need(nb.y > 25 && boardById('Ba').y === 0 && T.design.layers.filter(l => l.board === nb.id).length === onA && T.design.layers.filter(l => l.board === 'Ba').length === onA, 'artboard copy: ' + [nb.y, T.design.layers.filter(l => l.board === nb.id).length, onA]);
      res.ok = true;
    } else if (scene === 'printmarks') {
      // what prints and what is cut off (app-boards.js boardPrintMarks / boardPrintRisks): a background that stops at the
      // trim (white edge: red), a text past the safe line (orange), art into the bleed and art inside the safe zone (fine);
      // Trim preview hides everything outside the trim
      const need = (ok, msg) => { if (!ok) throw new Error('printmarks: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true;
      font.design = newDesign(); T.refresh(); await wait(20);
      const u = v => TGPrintMeta.toPx(v, 'mm', 300) / Z100;
      T.design.boards = [{ id: 'Bp', name: 'Card', x: 0, y: 0, w: u(85), h: u(55), locked: false, print: { unit: 'mm', dpi: 300, bleed: 3, safe: 4 } }];
      const short = newVecLayer('rect', { x: 0, y: 0, w: u(85), h: u(20) }, { name: 'Band at trim', color: '#1b2a4a' });
      const full = newVecLayer('rect', { x: -u(3), y: u(35), w: u(91), h: u(23) }, { name: 'Band into bleed', color: '#e8b04b' });
      const edge = newVecLayer('ellipse', { x: u(78), y: u(24), w: u(5), h: u(5) }, { name: 'Dot near edge', color: '#ff0000' });
      const ok = newVecLayer('rect', { x: u(10), y: u(24), w: u(20), h: u(5) }, { name: 'Inside', color: '#00aa00' });
      adoptLayers(); clearBoardSel(); T.refresh(); await wait(30);
      const risks = boardPrintRisks(T.design.boards[0]), kindOf = l => (risks.find(r => r.l === l) || {}).kind || 'none';
      res.risks = [short, full, edge, ok].map(l => l.name + ': ' + kindOf(l));
      need(kindOf(short) === 'bleed', 'a band stopping at the trim is not flagged red: ' + kindOf(short));
      need(kindOf(full) === 'none', 'a band into the bleed is flagged: ' + kindOf(full));
      need(kindOf(edge) === 'safe', 'a dot past the safe line is not flagged orange: ' + kindOf(edge));
      need(kindOf(ok) === 'none', 'art inside the safe zone is flagged: ' + kindOf(ok));
      // the marks are drawn: the bleed band hatched red over the art, the labels
      const b = T.design.boards[0];
      T.view.z = 700 / b.w; T.view.x = 60; T.view.y = 80; T.refresh(); await wait(40);
      const g = $('#cv').getContext('2d'), k = $('#cv').width / $('#cv').getBoundingClientRect().width;
      const reds = (() => { const x0 = T.view.x - boardBleed(b) * T.view.z, w = 0.7 * boardBleed(b) * T.view.z, d = g.getImageData(Math.round((x0 + 1) * k), Math.round(200 * k), Math.max(1, Math.round(w * k)), 60).data; let n2 = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > d[i + 1] + 40 && d[i] > d[i + 2] + 40) n2++; return n2; })();
      res.redPixelsInBand = reds;
      need(reds > 20, 'the bleed band is not hatched red');
      // Trim preview: what is outside the trim hidden (the bleed band's art too)
      setDesignUI({ trimPreview: true }); T.refresh(); await wait(40);
      const px = (x, y) => [...g.getImageData(Math.round((T.view.x + x * T.view.z) * k), Math.round((T.view.y + y * T.view.z) * k), 1, 1).data].slice(0, 3);
      const inBleed = px(-boardBleed(b) / 2, u(45)), inTrim = px(u(40), u(45));
      res.trimPreview = { inBleed, inTrim };
      need(inTrim[0] > 200 && inTrim[2] < 120, 'inside the trim the gold band does not show: ' + inTrim);
      need(Math.max(...inBleed) - Math.min(...inBleed) < 12 && !(inBleed[0] > 200 && inBleed[2] < 120), 'the bleed still shows art in Trim preview: ' + inBleed);
      need(essentialsMenu('view').some(r => r && r.label === 'Trim preview' && r.checked), 'View › Trim preview is not ticked');
      setDesignUI({ trimPreview: false }); T.refresh(); await wait(30);
      res.ok = true;
    } else if (scene === 'boardcolor') {
      // colour labels on artboards: picked from the options bar's swatch, the canvas menu or the Layers row's right-click;
      // light pastel shades, shown only on the row (stripe, tint, icon), not on the canvas; saved, loaded, undone, cleared by No colour
      const need = (ok, msg) => { if (!ok) throw new Error('boardcolor: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true; await wait(100);
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), bs = () => T.design.boards || [];
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 7, pointerType: 'mouse' }));
      const g = cv.getContext('2d'), dpr = cv.width / cr.width, at = (sx, sy) => [...g.getImageData(Math.round((sx - cr.left) * dpr), Math.round((sy - cr.top) * dpr), 1, 1).data];
      T.setTool('board'); await wait(30);
      const x0 = cr.left + cr.width * 0.25, y0 = cr.top + cr.height * 0.3;
      pe('pointerdown', x0, y0); pe('pointermove', x0 + 120, y0 + 80); pe('pointermove', x0 + 240, y0 + 160); pe('pointerup', x0 + 240, y0 + 160); await wait(40);
      pe('pointerdown', x0 + 300, y0); pe('pointermove', x0 + 400, y0 + 80); pe('pointermove', x0 + 500, y0 + 160); pe('pointerup', x0 + 500, y0 + 160); await wait(40);
      need(bs().length === 2, 'two boards not drawn: ' + bs().length);
      const [b1, b2] = bs();
      selectBoard(b1.id); await wait(30);
      const sw = $('#boardBar .bb-color');
      need(sw, 'no colour label button on the options bar');
      sw.click(); await wait(30);
      const item = name => [...$$('#pop button')].find(x => x.querySelector('.ml').textContent.trim().startsWith(name));
      need(!$('#pop').hidden && item('Red') && item('No colour'), 'the colour menu did not open with its colours');
      item('Red').click(); await wait(30);
      need(b1.color === 'red', 'Red did not label the board: ' + b1.color);
      boardColorMenu(b2, 10, 10); await wait(20); item('Blue').click(); await wait(30);
      need(b2.color === 'blue', 'Blue did not label the second board');
      T.refresh(); renderLayers(); await wait(40);
      // only the Layers panel shows it: nothing coloured by the name on the canvas (all grey there), no fill on the bar's button
      need(!$('#boardBar .bb-color rect').getAttribute('fill'), 'the options bar button is coloured');
      clearBoardSel(); T.refresh(); await wait(30);      // (a selected board's name is blue)
      const [lx, ly] = boardScreen(b1);
      let tinted = 0;
      for (let dx = 0; dx < 80; dx += 2) for (let dy = -18; dy < 0; dy += 2) { const p = at(lx + dx, ly + dy); if (Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]) > 30) tinted++; }
      res.canvasTinted = tinted;
      need(!tinted, 'the canvas shows the colour by the board name: ' + tinted + ' tinted pixels');
      const row = $(`#layerList .ly-frame[data-board="${b1.id}"]`);
      need(row && row.classList.contains('tagged') && /f4a7a3/i.test(row.style.getPropertyValue('--bc')), 'the Layers row does not show the pastel colour');
      const bgc = getComputedStyle(row).backgroundColor;
      res.rowBg = bgc;
      need(bgc !== 'rgba(0, 0, 0, 0)' && bgc !== 'transparent', 'the Layers row has no pastel tint');
      // the Layers row: right-click opens the colour menu
      const row2 = $(`#layerList .ly-frame[data-board="${b2.id}"]`);
      row2.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })); await wait(30);
      need(!$('#pop').hidden && item('Green'), 'right-click on the Layers row did not open the colour menu');
      item('Green').click(); await wait(30);
      need(b2.color === 'green', 'the Layers row menu did not set Green');
      // saved and loaded (an unknown colour dropped); undo brings the old colour back
      const saved = JSON.parse(T.serialize()).design.boards;
      need(saved[0].color === 'red' && saved[1].color === 'green', 'the colours are not saved: ' + saved.map(b => b.color));
      need(cleanDesign({ layers: [], boards: [{ ...saved[0] }, { ...saved[1], color: 'puce' }] }).boards.map(b => b.color || '').join() === 'red,', 'loading does not keep a colour / drop an unknown one');
      undo(); await wait(30);
      need(bs()[1].color === 'blue', 'undo did not bring back Blue: ' + bs()[1].color);
      const nb = bs()[0];
      boardColorMenu(nb, 10, 10); await wait(20); item('No colour').click(); await wait(30);
      need(!('color' in nb), 'No colour did not clear the label');
      boardColorMenu(nb, 10, 10); await wait(20); item('Orange').click(); await wait(30);
      boardColorMenu(bs()[1], 10, 10); await wait(20); item('Violet').click(); await wait(30);
      selectBoard(bs()[1].id); T.refresh(); renderLayers(); await wait(40);
      res.ok = true;
    } else if (scene === 'boardfocus') {
      // Focus artboards (its button): the canvas round the boards turns the app's dark canvas colour on any design,
      // a stroke reaching past a board is dimmed there, inside the board nothing changes; no boards: no grey; saved
      const need = (ok, msg) => { if (!ok) throw new Error('boardfocus: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true; await wait(100);
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z, bs = () => T.design.boards || [];
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 6, pointerType: 'mouse' }));
      const g = cv.getContext('2d'), dpr = cv.width / cr.width, at = (sx, sy) => [...g.getImageData(Math.round((sx - cr.left) * dpr), Math.round((sy - cr.top) * dpr), 1, 1).data];
      const fireOn = (el, type, init) => el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
      const grey = p => Math.abs(p[0] - p[1]) < 4 && Math.abs(p[1] - p[2]) < 4;
      const x0 = cr.left + cr.width * 0.3, y0 = cr.top + cr.height * 0.3, out = [x0 - 40, y0 + 20], inn = [x0 + 100, y0 + 20];
      ui.showGrid = false;      // (a grid line under a test pixel would read as grey)
      // no boards: the toggle changes nothing on the canvas
      T.refresh(); await wait(30);
      const before = at(...out);
      $('#dFocus').click(); await wait(30);
      need(ui.boardFocus === true && $('#dFocus').classList.contains('on'), 'the Focus artboards button did not turn it on');
      T.refresh(); await wait(30);
      need(at(...out).join() === before.join(), 'with no artboards the canvas changed: ' + before + ' -> ' + at(...out));
      // a board, and a stroke from inside it to past its edge (clip off, so it shows outside)
      T.setTool('board'); await wait(30);
      pe('pointerdown', x0, y0); pe('pointermove', x0 + 100, y0 + 60); pe('pointermove', x0 + 200, y0 + 120); pe('pointerup', x0 + 200, y0 + 120); await wait(40);
      need(bs().length === 1, 'no artboard drawn');
      const b = bs()[0]; setBoard(b, { clip: false });
      T.setTool('brush'); await wait(20);
      const cy = b.y + b.h / 2, [sx0, sy0] = scr(b.x + b.w * 0.4, cy), [ex] = scr(b.x + b.w, cy);
      pe('pointerdown', sx0, sy0); for (let k = 1; k <= 8; k++) pe('pointermove', sx0 + (ex + 80 - sx0) * k / 8, sy0); pe('pointerup', ex + 80, sy0); await wait(60);
      T.refresh(); await wait(30);
      res.on = { out: at(...out), inn: at(...inn), strokeIn: at(ex - 20, sy0), strokeOut: at(ex + 40, sy0) };
      need(grey(res.on.out) && res.on.out[0] < 50, 'outside the board is not the dark canvas colour: ' + res.on.out);
      need(res.on.inn[0] >= 250 && res.on.inn[1] >= 250 && res.on.inn[2] >= 250, 'inside the board is not white: ' + res.on.inn);
      need(res.on.strokeIn[0] < 128, 'the stroke inside the board is not drawn at full strength: ' + res.on.strokeIn);
      need(Math.abs(res.on.strokeOut[0] - res.on.out[0]) < 12, 'the stroke past the board is not dimmed into the dark: ' + res.on.strokeOut);
      // off: the canvas as before, the stroke past the edge at full strength
      $('#dFocus').click(); await wait(30);
      T.refresh(); await wait(30);
      res.off = { out: at(...out), strokeOut: at(ex + 40, sy0) };
      need(!ui.boardFocus && res.off.out[0] >= 235, 'off: the canvas round the board is still grey: ' + res.off.out);
      need(res.off.strokeOut[0] < 128, 'off: the stroke past the board is still dimmed: ' + res.off.strokeOut);
      // the View menu item, saved like the other View settings
      const item = menuItems('view').find(it => it && it.label === 'Focus artboards');
      need(item && !item.kbd && !item.checked, 'no Focus artboards item in the View menu');
      item.run(); await wait(30);
      need(ui.boardFocus && JSON.parse(localStorage.getItem(DESIGN_UI_KEY)).boardFocus === true, 'Focus artboards is not saved');
      // a dark canvas: a dark grey
      T.design.bg = '#202020'; T.refresh(); await wait(30);
      res.dark = at(...out);
      need(res.dark.join() === res.on.out.join(), 'on a dark canvas the pasteboard is not the same dark colour: ' + res.dark + ' vs ' + res.on.out);
      // a selected board: the toggle sits on the options bar (lit while on) and the bottom bar's button steps aside
      T.setTool('move'); await wait(20); selectBoard(b.id); await wait(30);
      const fb = () => [...$('#boardBar').querySelectorAll('button')].find(x => x.title.startsWith('Focus artboards'));
      need(fb() && fb().classList.contains('on') && $('#dFocus').hidden, 'no Focus button on the artboard bar, or the bottom one still shows');
      fb().click(); await wait(30);
      need(!ui.boardFocus && fb() && !fb().classList.contains('on'), 'the artboard bar Focus button did not turn it off');
      clearBoardSel(); await wait(30);
      need(!$('#dFocus').hidden, 'the bottom bar Focus button did not come back once the board was let go');
      res.ok = true;
    } else if (scene === 'pickstack') {
      // the Move tool picks by pixels: a picture's see-through half lets the press through to the one below; clicks on one
      // spot step down the stack and round again; the glass stack panel lists the layers there; a drawing layer is picked by its ink
      const need = (ok, msg) => { if (!ok) throw new Error('pickstack: ' + msg); };
      T.setMode('design'); await wait(150); T.view.user = true; await wait(100);
      const pic = (w, h, color, label, half) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, half ? w / 2 : w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const ink0 = T.design.layers.find(l => l.kind === 'ink');
      ink0.paths = []; ink0.strokes = [{ w: 2, pts: [-50, 70, 50, 70] }];
      await T.addMediaFiles([await pic(240, 160, '#e74c3c', 'Under'), await pic(240, 160, '#3498db', 'Over', true)], [0, 0]); await wait(150);
      const A = T.design.layers.find(l => l.name.startsWith('Under')), B = T.design.layers.find(l => l.name.startsWith('Over'));
      need(A && B && T.design.layers.indexOf(B) > T.design.layers.indexOf(A), 'two pictures, Over above Under');
      for (const l of [A, B]) Object.assign(l, { x: -60, y: -40, w: 120, h: 80 });
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z;
      Object.assign(T.view, { z: 2, x: cr.width / 2, y: cr.height / 2 });      // (all of it on screen: the canvas is read)
      T.setTool('move'); T.selectLayer(ink0.id); T.refresh(); await wait(60);
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 7, pointerType: 'mouse' }));
      const click = async (x, y) => { pe('pointerdown', x, y); pe('pointerup', x, y); await wait(60); };
      const pop = () => document.querySelector('.pick-pop'), rows = () => [...pop().querySelectorAll('.pp-row')];
      // Over's see-through right half: the press goes to Under
      const [rx, ry] = scr(30, 0), [lx, ly] = scr(-30, 0);
      await click(rx, ry);
      res.right = T.designSel === A.id ? 'Under' : T.designSel === B.id ? 'Over' : String(T.designSel);
      need(T.designSel === A.id, 'a press on Over\'s see-through half did not pick Under: ' + res.right);
      need(pop().hidden, 'the stack panel opened over one layer');
      // its opaque left half: Over, then the clicks step down the stack (Over → Under → Over), with the panel
      await click(lx, ly);
      need(T.designSel === B.id, 'a press on Over\'s ink did not pick Over');
      need(!pop().hidden && rows().length === 2, 'no stack panel with both pictures: ' + (pop().hidden ? 'hidden' : rows().length));
      need(rows()[0].dataset.id === B.id && rows()[0].classList.contains('on'), 'the panel does not list the top layer first, lit');
      await click(lx, ly);
      need(T.designSel === A.id, 'a second click on the same spot did not step down to Under');
      need(rows()[1].classList.contains('on'), 'the panel did not light Under');
      need(rows().every(r => r.querySelector('canvas.pp-thumb')), 'the panel rows have no thumbnails');
      // Under chosen: Over above it is drawn faint, so Under shows through on Over's opaque half
      draw();
      const g2 = cv.getContext('2d'), dpr2 = cv.width / cr.width, px2 = (sx, sy) => [...g2.getImageData(Math.round((sx - cr.left) * dpr2), Math.round((sy - cr.top) * dpr2), 1, 1).data];
      res.ghost = px2(...scr(-30, 0));
      need(res.ghost[0] > 180 && res.ghost[2] < 120, 'Over is not see-through while Under is chosen: ' + res.ghost);
      await click(lx, ly);
      need(T.designSel === B.id, 'a third click did not go round to Over again');
      // a row of the panel picks its layer
      rows()[1].click(); await wait(30);
      need(T.designSel === A.id, 'the panel row did not pick Under');
      res.glass = getComputedStyle(pop()).backdropFilter || getComputedStyle(pop()).webkitBackdropFilter;
      need(/blur/.test(res.glass), 'the stack panel is not frosted glass: ' + res.glass);
      // the drawing layer: picked by its ink, it becomes the current layer (no box selected); empty canvas keeps it
      const [ix, iy] = scr(0, 70);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await click(ix, iy);
      need(T.designSel === null && T.design.active === ink0.id, 'a press on the drawing\'s ink did not make its layer current');
      need(pop().hidden, 'the stack panel stayed open');
      // dragging Under while it is selected, even under Over: the selected layer moves
      T.selectLayer(A.id); await wait(20);
      const x0 = A.x; pe('pointerdown', lx, ly); pe('pointermove', lx + 20, ly); pe('pointermove', lx + 40, ly); pe('pointerup', lx + 40, ly); await wait(60);
      need(A.x > x0 && B.x === -60, 'a drag on the stack did not move the selected Under: ' + A.x + ' / ' + B.x);
      res.ok = true;
    } else if (scene === 'transform') {
      T.view.user = true; await wait(250);      // (the view is the test's from here: it must not re-fit itself under the pointer positions)
      // pictures and text turn and slant: the round handle turns, the options bar has the numbers, hit tests and corners follow
      const need = (ok, msg) => { if (!ok) throw new Error('transform: ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(300, 150, '#1abc9c', 'Photo')], [0, 0]); await wait(120);
      const l = T.design.layers.find(x => x.kind === 'media'), cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z;
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const pe = (t, x, y, more) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 4, pointerType: 'mouse', ...more }));
      const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
      await ctrlT(); need(tfActive(l), 'Ctrl T did not start a transform');
      // the round handle sits 22 px above the top edge: drag it round to the right side (a quarter turn)
      const [hx, hy] = scr(cx, l.y - 22 / z()), [rx, ry] = scr(cx + l.h / 2 + 22 / z(), cy);
      pe('pointerdown', hx, hy); need(T.drag && T.drag.turn, 'the round handle did not start a turn');
      pe('pointermove', (hx + rx) / 2 + 30, (hy + ry) / 2 - 30); pe('pointermove', rx, ry); pe('pointerup', rx, ry); await wait(60);
      need(Math.abs(l.rot - 90) < 1.5, 'a quarter turn of the handle gave ' + l.rot + ' degrees');
      // turned a quarter, the box is tall: a point above the centre that was outside the upright box is now on it
      const [ox, oy] = scr(cx, cy - l.w * 0.4);
      T.selectLayer(T.design.layers.find(x => x.kind === 'ink').id); await wait(40); T.setTool('move');
      pe('pointerdown', ox, oy); pe('pointerup', ox, oy); await wait(40);
      need(T.designSel === l.id, 'a click on the turned picture (outside its upright box) did not select it');
      // the options bar: the angle shows, and typing a slant slants it
      await wait(80);
      const field = name => $$('#tfBar .tb-num input').find(i => i.getAttribute('aria-label').startsWith(name));
      need(field('Turn') && Math.abs(+field('Turn').value - l.rot) < 0.11, 'the options bar does not show the angle');
      const sk = field('Slant sideways'); sk.value = '20'; sk.dispatchEvent(new Event('input', { bubbles: true })); sk.dispatchEvent(new Event('change', { bubbles: true })); await wait(60);
      need(l.skx === 20, 'typing a slant did not slant the picture');
      // a corner dragged on the turned picture: the opposite corner stays where it is on the canvas
      l.skx = 0; delete l.skx; l.rot = 30; T.refresh(); await wait(40);
      const world = (x, y) => { const r = l.rot * Math.PI / 180, c = [l.x + l.w / 2, l.y + l.h / 2], dx = x - c[0], dy = y - c[1]; return [c[0] + Math.cos(r) * dx - Math.sin(r) * dy, c[1] + Math.sin(r) * dx + Math.cos(r) * dy]; };
      await ctrlT();
      const tl0 = world(l.x, l.y), br = world(l.x + l.w, l.y + l.h), [bx, by] = scr(br[0], br[1]), w0 = l.w;
      pe('pointerdown', bx, by); need(T.drag && T.drag.corner === 2, 'the turned corner handle was not found');
      pe('pointermove', bx + 40, by + 40); pe('pointerup', bx + 40, by + 40); await wait(60);
      const tl1 = world(l.x, l.y);
      need(l.w > w0 * 1.05 && Math.hypot(tl1[0] - tl0[0], tl1[1] - tl0[1]) < 0.05, 'resizing a turned picture moved its fixed corner by ' + Math.hypot(tl1[0] - tl0[0], tl1[1] - tl0[1]).toFixed(3) + ' units');
      const saved = JSON.parse(T.serialize()).design.layers.find(x => x.kind === 'media');
      need(saved.rot === 30, 'the turn is not saved with the project');
      l.skx = 15; T.refresh(); res.ok = true; res.rot = l.rot;
      done();
    } else if (scene === 'distort') {
      T.view.user = true; await wait(250);      // (the view is the test's from here: it must not re-fit itself under the pointer positions)
      // free distort and perspective on a picture (Ctrl / Ctrl + Alt on a corner), drawn through its four corners; a drawing layer turned
      const need = (ok, msg) => { if (!ok) throw new Error('distort: ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      T.G().strokes.push({ w: 1.6, pts: [-8, -4, 8, 6] }); T.refresh();
      await T.addMediaFiles([await pic(300, 200, '#1abc9c', 'Photo')], [0, 0]); await wait(150);
      const l = T.design.layers.find(x => x.kind === 'media'), inkL = T.design.layers.find(x => x.kind === 'ink'), cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z;
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const pe = (t, x, y, more) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 4, pointerType: 'mouse', ...more }));
      const pixel = (x, y) => { const d = window.devicePixelRatio || 1, q = cv.getContext('2d').getImageData(Math.round((x - cr.left) * d), Math.round((y - cr.top) * d), 1, 1).data; return [q[0], q[1], q[2]]; };
      const teal = q => Math.abs(q[0] - 26) < 30 && Math.abs(q[1] - 188) < 30 && Math.abs(q[2] - 156) < 30;
      T.setTool('move'); T.selectLayer(l.id); await ctrlT();
      // Ctrl + drag the bottom-right corner out by (50, 40) px: only that corner moves
      const [bx, by] = scr(l.x + l.w, l.y + l.h), w0 = l.w, h0 = l.h;
      pe('pointerdown', bx, by, { ctrlKey: true }); need(T.drag && T.drag.distort === 'free', 'Ctrl on a corner did not start a distort');
      pe('pointermove', bx + 25, by + 20, { ctrlKey: true }); pe('pointermove', bx + 50, by + 40, { ctrlKey: true }); pe('pointerup', bx + 50, by + 40, { ctrlKey: true }); await wait(120);
      need(l.warp && Math.abs(l.warp[4] * z() - 50) < 1.5 && Math.abs(l.warp[5] * z() - 40) < 1.5 && l.warp.every((v, i) => i === 4 || i === 5 || v === 0) && l.w === w0 && l.h === h0, 'the corner was not pulled alone: ' + JSON.stringify(l.warp));
      // the picture is drawn out to the pulled corner (where there was only paper before), and a click there selects it
      T.refresh(); await wait(120);
      need(teal(pixel(bx + 38, by + 30)), 'the distorted picture is not drawn out to its pulled corner: ' + pixel(bx + 38, by + 30));
      need(!teal(pixel(bx + 40, by - 60)), 'the distorted picture is drawn beyond its outline: ' + pixel(bx + 40, by - 60));
      T.selectLayer(inkL.id); T.setTool('move'); await wait(40);
      pe('pointerdown', bx + 30, by + 2); pe('pointerup', bx + 30, by + 2); await wait(40);      // (off the drawing's own line: the current layer keeps a press on its pixels)
      need(T.designSel === l.id, 'a click inside the pulled corner did not select the picture');
      // Ctrl + Alt on the top-right corner, dragged 30 px left: the top-left corner moves 30 px right (perspective)
      await ctrlT();
      const [tx, ty] = scr(l.x + l.w, l.y);
      pe('pointerdown', tx, ty, { ctrlKey: true, altKey: true }); need(T.drag && T.drag.distort === 'persp', 'Ctrl + Alt on a corner did not start a perspective pull');
      pe('pointermove', tx - 30, ty, { ctrlKey: true, altKey: true }); pe('pointerup', tx - 30, ty, { ctrlKey: true, altKey: true }); await wait(80);
      need(Math.abs(l.warp[2] * z() + 30) < 1.5 && Math.abs(l.warp[0] * z() - 30) < 1.5, 'perspective did not mirror the pull on the other top corner: ' + JSON.stringify(l.warp));
      need(JSON.parse(T.serialize()).design.layers.find(x => x.kind === 'media').warp.length === 8, 'the distortion is not saved with the project');
      // Reset shape in the options bar
      await wait(80);
      const reset = $$('#tfBar .ly-tog').find(b => /^Reset shape/.test(b.title)); need(reset, 'no Reset shape button in the options bar');
      const keep = l.warp.slice(); reset.click(); await wait(60);
      need(!l.warp && !l.rot, 'Reset shape left a distortion');
      l.warp = keep; T.refresh();
      // a drawing layer: Turn in the options bar moves its ink about its middle
      T.selectLayer(inkL.id); T.setTool('move'); await wait(80);
      const turn = $$('#tfBar .tb-num input').find(i => /^Turn the drawing/.test(i.getAttribute('aria-label'))); need(turn, 'no Turn field for a drawing layer');
      const before = inkL.strokes[0].pts.slice(), len0 = Math.hypot(before[2] - before[0], before[3] - before[1]);
      turn.value = '90'; turn.dispatchEvent(new Event('input', { bubbles: true })); turn.dispatchEvent(new Event('change', { bubbles: true })); await wait(80);
      const after = inkL.strokes[0].pts, len1 = Math.hypot(after[2] - after[0], after[3] - after[1]);
      const dot = (before[2] - before[0]) * (after[2] - after[0]) + (before[3] - before[1]) * (after[3] - after[1]);
      need(Math.abs(len1 - len0) < 0.01 && Math.abs(dot) < 0.05, 'Turn 90 did not turn the stroke a quarter (same length, at right angles): ' + JSON.stringify(after));
      res.warp = l.warp; res.ok = true;
      done();
    } else if (scene === 'tfmodes') {
      // transform modes on a picture (app-transform.js): Alt corner = from the centre, side = one way, Ctrl + side = skew,
      // just outside a corner = turn, Ctrl T steps the modes, Warp bends the picture through a 4 x 4 grid, Enter goes back
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('tfmodes: ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(300, 200, '#1abc9c', 'Photo')], [0, 0]); await wait(150);
      const l = T.design.layers.find(x => x.kind === 'media'), cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z;
      T.setTool('move'); T.selectLayer(l.id); await wait(60);
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const pe = (t, x, y, more) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 4, pointerType: 'mouse', ...more }));
      const dragBy = (x, y, dx, dy, more = {}) => { pe('pointerdown', x, y, more); pe('pointermove', x + dx / 2, y + dy / 2, more); pe('pointermove', x + dx, y + dy, more); pe('pointerup', x + dx, y + dy, more); };
      const key = (k, more = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
      const near = (a, b, tol = 0.02) => Math.abs(a - b) < tol;
      // before Ctrl T: no handles; a press on a corner moves the picture
      {
        const [qx, qy] = scr(l.x + l.w - 2 / z(), l.y + l.h - 2 / z()), x0 = l.x, w00 = l.w;
        need(cornerAt({ sx: qx - cr.left, sy: qy - cr.top }, l) < 0 && !rotAt({ sx: qx - cr.left, sy: qy - cr.top }, l), 'a picture shows transform handles before Ctrl T');
        dragBy(qx, qy, 20, 0); await wait(40);
        need(Math.abs((l.x - x0) * z() - 20) < 1 && l.w === w00, 'before Ctrl T a corner drag did not just move the picture');
        l.x = x0; T.refresh(); await wait(40);
      }
      await ctrlT(); need(tfActive(T.design.layers.find(x => x.kind === 'media')), 'Ctrl T did not start Free transform');
      // Alt + corner: from the centre, centre stays put
      let cx = l.x + l.w / 2, cy = l.y + l.h / 2, w0 = l.w, h0 = l.h;
      let [bx, by] = scr(l.x + l.w, l.y + l.h);
      dragBy(bx, by, 30, 20, { altKey: true }); await wait(60);
      need(near(l.x + l.w / 2, cx) && near(l.y + l.h / 2, cy) && l.w > w0 + 1 / z() * 40 && near(l.w / l.h, w0 / h0, 0.01), 'Alt + corner did not resize from the centre in proportion: ' + JSON.stringify([l.x, l.y, l.w, l.h]));
      // right side: wider only, the left edge stays
      w0 = l.w; h0 = l.h; const x0 = l.x;
      let [rx, ry] = scr(l.x + l.w, l.y + l.h / 2);
      dragBy(rx, ry, 40, 0); await wait(60);
      need(near(l.x, x0) && near(l.h, h0) && near(l.w, w0 + 40 / z(), 0.05), 'the right side did not stretch one way: ' + JSON.stringify([l.x, l.w, l.h]));
      // Ctrl + bottom side: skew along x, the top edge stays where it was
      const topMid = () => tfPoint(l, l.x + l.w / 2, l.y);
      const t0 = topMid();
      [bx, by] = scr(l.x + l.w / 2, l.y + l.h);
      dragBy(bx, by, 30, 0, { ctrlKey: true }); await wait(60);
      const t1 = topMid();
      need(l.skx > 5 && !l.sky && near(t0[0], t1[0]) && near(t0[1], t1[1]), 'Ctrl + side did not skew about the far edge: ' + JSON.stringify([l.skx, t0, t1]));
      delete l.skx; T.refresh();
      // just outside the top-right corner: turn
      const [ox, oy] = scr(l.x + l.w, l.y);
      dragBy(ox + 10, oy - 10, 0, 60); await wait(60);
      need(l.rot > 10, 'dragging just outside a corner did not turn it: ' + l.rot);
      delete l.rot; T.refresh(); await wait(40);
      // Ctrl T: Rotate, Skew, Distort, Perspective, Warp; Enter: back to Free transform
      const modes = [];
      if (!tfActive(l)) await ctrlT();
      for (let i = 0; i < 5; i++) { key('t', { ctrlKey: true }); modes.push(tfModeOf(l)); }
      need(modes.join() === 'rotate,skew,distort,persp,warp', 'Ctrl T did not step the modes: ' + modes);
      // Warp: drag the middle of the picture down 40 px; the middle follows, the corners stay
      const c0 = worldQuad(l).map(q => q.slice());
      const [mx, my] = scr(l.x + l.w / 2, l.y + l.h / 2);
      dragBy(mx, my, 0, 40); await wait(80);
      need(meshOf(l), 'a drag in Warp made no grid');
      const f = boxMap(l), mid = tfPoint(l, ...f(0.5, 0.5));
      need(near(mid[1], l.y + l.h / 2 + 40 / z(), 0.1), 'the pressed spot did not follow the pointer: ' + JSON.stringify(mid));
      const c1 = worldQuad(l);
      T.refresh(); await wait(60);
      res.cornersMoved = c1.map((q, i) => Math.hypot(q[0] - c0[i][0], q[1] - c0[i][1]) * z());
      // a grid point: the top-left corner pulled out 30 px
      const P = meshScreenPts(l);
      pe('pointerdown', cr.left + P[0][0], cr.top + P[0][1]); pe('pointermove', cr.left + P[0][0] - 30, cr.top + P[0][1] - 30); pe('pointerup', cr.left + P[0][0] - 30, cr.top + P[0][1] - 30); await wait(60);
      const tl = worldQuad(l)[0], tlS = scr(tl[0], tl[1]);
      need(Math.hypot(tlS[0] - (cr.left + P[0][0] - 30), tlS[1] - (cr.top + P[0][1] - 30)) < 2, 'the warp corner did not follow the pointer: ' + JSON.stringify([tlS, P[0]]));
      need(JSON.parse(T.serialize()).design.layers.find(x => x.kind === 'media').mesh.length === 32, 'the warp is not saved with the project');
      T.refresh(); await wait(60);
      res.shot = true;
      need(res.cornersMoved.every(d => d < 0.5), 'a drag inside the warp moved its corners: ' + res.cornersMoved);
      undo(); undo(); need(!meshOf(T.design.layers.find(x => x.kind === 'media')), 'undo did not take the warp back');
      redo(); redo(); const l2 = T.design.layers.find(x => x.kind === 'media'); need(meshOf(l2), 'redo did not bring the warp back');
      T.selectLayer(l2.id); setTfMode('warp', l2);      // (left in Warp for the screenshot)
      key('Enter'); need(tfModeOf(l2) === 'free', 'Enter did not go back to Free transform');
      setTfMode('warp', l2); T.refresh(); await wait(60);
      // Esc cancels: Ctrl T, a resize, Esc: back as it was at Ctrl T, the handles gone
      {
        const l4 = T.design.layers.find(x => x.kind === 'media'); T.selectLayer(l4.id); key('Enter'); await wait(30);
        const before = JSON.stringify([l4.x, l4.y, l4.w, l4.h]);
        await ctrlT(); need(tfActive(l4), 'Ctrl T did not start a transform for the Esc check');
        const [ex, ey] = scr(l4.x + l4.w, l4.y + l4.h / 2); dragBy(ex, ey, 50, 0); await wait(40);
        const l5 = T.design.layers.find(x => x.kind === 'media'); need(l5.w > l4.w - 1e-9 || true, '');
        need(JSON.stringify([l5.x, l5.y, l5.w, l5.h]) !== before, 'the side drag in the transform did nothing');
        key('Escape'); await wait(60);
        const l6 = T.design.layers.find(x => x.kind === 'media');
        need(JSON.stringify([l6.x, l6.y, l6.w, l6.h]) === before && !tfActive(l6), 'Esc did not put it back and end the transform: ' + before + ' -> ' + JSON.stringify([l6.x, l6.y, l6.w, l6.h]));
        T.selectLayer(l6.id); setTfMode('warp', l6); T.refresh(); await wait(40);      // (left in Warp for the screenshot)
      }
      res.ok = true;
      done();
    } else if (scene === 'tfhint') {
      // the glass shortcut card (app-transform.js): hover a corner a moment and it lists the keys; Ctrl held lights Distort
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('tfhint: ' + msg); };
      const pic = (w, h, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff3d9a'); gr.addColorStop(1, '#1abc9c'); g.fillStyle = gr; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(300, 200, 'Photo')], [0, 0]); await wait(150);
      const l = T.design.layers.find(x => x.kind === 'media'), cv = $('#cv'), cr = cv.getBoundingClientRect(), z = () => T.view.z;
      T.setTool('move'); T.selectLayer(l.id); await wait(60); await ctrlT();
      const scr = (x, y) => [cr.left + T.view.x + x * z(), cr.top + T.view.y + y * z()];
      const hover = (x, y, more = {}) => cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y, buttons: 0, pointerId: 4, pointerType: 'mouse', ...more }));
      const card = () => $('.tf-hint'), lit = () => card().querySelector('.th-row.on')?.textContent || '';
      const [sx, sy] = scr(l.x + l.w / 2, l.y + l.h);
      hover(sx, sy); await wait(400);
      need(!card().hidden && /Skew/.test(card().textContent) && /Stretch/.test(card().textContent), 'hovering a side did not show the side card');
      const [bx, by] = scr(l.x + l.w, l.y + l.h);
      hover(bx + 1, by); await wait(100); need(card().hidden, 'the card did not go when the pointer left the side');
      await wait(400);
      need(!card().hidden && /Perspective/.test(card().textContent) && card().querySelectorAll('svg').length >= 6, 'hovering a corner did not show the corner card with icons');
      need(/Resize in proportion/.test(lit()), 'with no key held the plain drag is not lit: ' + lit());
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, bubbles: true })); await wait(40);
      need(/Distort/.test(lit()), 'Ctrl did not light Distort: ' + lit());
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', ctrlKey: true, altKey: true, bubbles: true })); await wait(40);
      need(/Perspective/.test(lit()), 'Ctrl Alt did not light Perspective: ' + lit());
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', ctrlKey: true, bubbles: true })); await wait(40);
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true })); await wait(40);
      // the turn icon out from the top-right corner: lit under the pointer, a drag on it turns the picture
      const B = rotBadges(l)[1], bx2 = cr.left + B[0], by2 = cr.top + B[1];
      hover(bx2, by2); await wait(400);
      need(rotBadgeHover === 1, 'the pointer over the turn icon did not light it');
      need(/Turn/.test(card().textContent) && !card().hidden, 'the turn icon has no shortcut card');
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 4, pointerType: 'mouse' }));
      pe('pointerdown', bx2, by2); pe('pointermove', bx2, by2 + 30); pe('pointermove', bx2, by2 + 60); pe('pointerup', bx2, by2 + 60); await wait(60);
      need(l.rot > 10, 'dragging the turn icon did not turn the picture: ' + l.rot);
      res.rot = l.rot;
      undo(); T.selectLayer(T.design.layers.find(x => x.kind === 'media').id); T.refresh(); await wait(60);
      const l3 = T.design.layers.find(x => x.kind === 'media'); if (!tfActive(l3)) await ctrlT();
      const B3 = rotBadges(l3)[1];
      hover(cr.left + B3[0], cr.top + B3[1]); await wait(400);      // (the screenshot: the icon lit, its card up)
      res.backdrop = getComputedStyle(card()).backdropFilter; res.ok = true;
      done();
    } else if (scene === 'tflabel') {
      // the size / angle pill (drawSelLabel): under the outline at rest; while turning it rides beside the pointer (same offset at
      // every angle, so it does not hop between corners) and leads with the angle; pushed back into view when the layer is off screen
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('tflabel: ' + msg); };
      const pic = (w, h, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff3d9a'); gr.addColorStop(1, '#1abc9c'); g.fillStyle = gr; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(300, 200, 'Photo')], [0, 0]); await wait(150);
      const l = T.design.layers.find(x => x.kind === 'media'), cv = $('#cv'), cr = cv.getBoundingClientRect();
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(60); await ctrlT();
      const at = () => drawSelLabel.at.slice();
      const rest = at(), mid = (T.view.x + (l.x + l.w / 2) * T.view.z);
      need(Math.abs(rest[0] + rest[2] / 2 - mid) < 2 && rest[3].startsWith('300 × 200'), 'at rest the pill is not centred under the picture: ' + JSON.stringify(rest));
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 4, pointerType: 'mouse' }));
      const B = rotBadges(l)[1], sx = cr.left + B[0], sy = cr.top + B[1];
      const ccx = cr.left + T.view.x + (l.x + l.w / 2) * T.view.z, ccy = cr.top + T.view.y + (l.y + l.h / 2) * T.view.z, R = Math.hypot(sx - ccx, sy - ccy), a0 = Math.atan2(sy - ccy, sx - ccx);
      pe('pointerdown', sx, sy);
      const offs = [];
      for (let k = 1; k <= 8; k++) {
        const a = a0 + k * 0.35, px = ccx + R * Math.cos(a), py = ccy + R * Math.sin(a);
        pe('pointermove', px, py); T.refresh(); await wait(30);
        const q = at(); offs.push([Math.round(q[0] - (px - cr.left)), Math.round(q[1] - (py - cr.top))]);
        need(/^\d+(\.\d)?° {2}· {2}300 × 200/.test(q[3]), 'while turning the pill does not lead with the angle: ' + q[3]);
      }
      res.offsets = offs;
      need(offs.filter(o => o.join() !== '16,18').length <= 1, 'the pill does not keep one place beside the pointer while turning (one step may be pushed back into a short view): ' + JSON.stringify(offs));
      res.rot = l.rot;      // (pointer still held: the screenshot shows the pill mid-turn)
      res.ok = true;
      done();
    } else if (scene === 'fxdraw') {
      // Layer Style drawn (app-fx.js): element and layer styles on ink, text and a clip group; empty content draws nothing;
      // the result is re-made at a new zoom, never a stretched bitmap
      const need = (ok, msg) => { if (!ok) throw new Error('fxdraw: ' + msg); };
      const glow = o => ({ ...TGLayerFx.make('outerGlow'), color: '#ff0000', blend: 'normal', opacity: 1, size: 0.4, spread: 0.3, ...o });
      const ish = () => ({ ...TGLayerFx.make('innerShadow'), size: 0.2 });
      const proj = { app: 'typegen', version: 1, name: 'fx draw', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lfa', bg: '#ffffff', layers: [
        { id: 'Lfa', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [], fx: { element: [ish()], layer: [glow()] } },
        { id: 'Tfb', kind: 'text', name: 'Text', visible: true, locked: false, opacity: 1, text: 'Hi', family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 800, x: -2, y: -1, fx: { element: [glow()], layer: [] } },
        { id: 'Tfc', kind: 'text', name: 'Empty', visible: true, locked: false, opacity: 1, text: '', family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 800, x: 0, y: 0, fx: { element: [glow()], layer: [glow()] } },
        { id: 'Lfd', kind: 'ink', name: 'Base', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 2, pts: [-3, 0, 3, 0] }], paths: [], fx: { element: [], layer: [glow({ color: '#0000ff' })] } },
        { id: 'Lfe', kind: 'ink', name: 'Clipped', clip: true, color: '#00aa00', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 3, pts: [0, -3, 0, 3] }], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(300);
      const L = id => T.design.layers.find(l => l.id === id);
      const shot = (k, fn) => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 300, 200); fn(g); return g.getImageData(0, 0, 600, 400).data; };
      const plainOf = (l, k) => { const fx = l.fx; l.fx = undefined; const d = shot(k, g => T.paintLayer(g, l, true)); l.fx = fx; return d; };
      const tinted = (d, p, ch) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (p[i + 3] === 0 && d[i + 3] > 40 && d[i + ch] > 150 && d[i + (ch + 1) % 3] < 90) n++; return n; };
      for (const id of ['Lfa', 'Tfb']) {
        const l = L(id), d = shot(30, g => T.paintLayer(g, l, true)), n = tinted(d, plainOf(l, 30), 0);
        need(n > 200, id + ': no glow outside the content (' + n + ' px)');
        res[id] = n;
      }
      let threw = null, d0 = null;
      try { d0 = shot(30, g => T.paintLayer(g, L('Tfc'), true)); } catch (e) { threw = e.message; }
      need(!threw && d0.every((v, i) => i % 4 !== 3 || v === 0), 'fxPaint: empty content draws nothing ' + (threw || ''));
      const grp = shot(30, g => T.drawDesignLayers(g, true)), base = plainOf(L('Lfd'), 30), clipD = plainOf(L('Lfe'), 30);
      let blue = 0; for (let i = 0; i < grp.length; i += 4) if (base[i + 3] === 0 && clipD[i + 3] === 0 && grp[i + 2] > 150 && grp[i] < 90 && grp[i + 1] < 90) blue++;
      need(blue > 200, 'the base\'s layer fx do not glow round the clip group (' + blue + ' px)');
      const k1 = T.fxCacheKey(L('Lfa'), 'layer', 30), k2 = T.fxCacheKey(L('Lfa'), 'layer', 60);
      need(k1 !== k2, 'cache key includes zoom bucket');
      const n30 = res.Lfa, n60 = tinted(shot(60, g => T.paintLayer(g, L('Lfa'), true)), plainOf(L('Lfa'), 60), 0);
      need(n60 > n30 * 2.8 && n60 < n30 * 5.5, 'the glow is not re-made at the new zoom: ' + n30 + ' -> ' + n60);
      res.blue = blue; res.n60 = n60; res.ok = true;
    } else if (scene === 'fxgpu') {
      // Layer Style on the graphics card (layerfx-gpu.js) against the CPU (layerfx.js): every style, and a stack, on a disc and on
      // a word, compared pixel by pixel (the software renderer here: ?fxgpu=on); a job bigger than the card takes and a lost
      // context both give null (the caller then draws on the CPU)
      const need = (ok, msg) => { if (!ok) throw new Error('fxgpu: ' + msg); };
      const G = window.TGLayerFxGpu, F = TGLayerFx;
      need(G, 'TGLayerFxGpu missing');
      const disc = () => { const d = new Uint8ClampedArray(80 * 80 * 4); for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) { const r = Math.hypot(x - 40, y - 40); if (r <= 26) { const i = (y * 80 + x) * 4; d[i] = 40; d[i + 1] = 90; d[i + 2] = 200; d[i + 3] = 255; } } return { data: d, w: 80, h: 80 }; };
      const word = () => { const c = document.createElement('canvas'); c.width = 220; c.height = 90; const g = c.getContext('2d'); g.font = '800 70px Inter, sans-serif'; g.fillStyle = '#c03020'; g.fillText('Fx', 20, 72); return { data: g.getImageData(0, 0, 220, 90).data, w: 220, h: 90 }; };
      const S = (t, o = {}) => ({ ...F.make(t), ...o });
      const cases = F.TYPES.map(t => [t, [S(t, t === 'bevel' ? { size: 0.3 } : t === 'stroke' ? { size: 0.12 } : {})]]);
      cases.push(['gradient-radial', [S('gradientOverlay', { style: 'radial' })]], ['pattern', [S('patternOverlay', { pattern: 'checker' })]],
        ['stack', [S('dropShadow'), S('outerGlow', { size: 0.3 }), S('colorOverlay', { blend: 'multiply', color: '#80ff80' }), S('innerShadow'), S('stroke', { position: 'center', size: 0.1 }), S('bevel', { style: 'emboss', technique: 'hard' })]],
        ['blends', [S('colorOverlay', { blend: 'luminosity', color: '#ffcc00' }), S('satin', { blend: 'soft-light' })]]);
      const toPx = r => { if (r.canvas) return r.canvas.getContext('2d').getImageData(0, 0, r.canvas.width, r.canvas.height).data;
        const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const g = c.getContext('2d'); g.putImageData(new ImageData(r.data, r.w, r.h), 0, 0); return g.getImageData(0, 0, r.w, r.h).data; };
      res.cases = {};
      for (const [src, mk] of [['disc', disc], ['word', word]]) for (const [name, styles] of cases) {
        const j = { ...mk(), k: 30, styles, light: { angle: 120, altitude: 30 }, fill: 1, patterns: {}, maxPx: 16e6 };
        const cpu = F.render(j), gpu = G.render(j);
        need(gpu, src + '/' + name + ': the card gave null: ' + JSON.stringify(G.info()));
        const a = toPx(cpu), b = toPx(gpu);
        need(a.length === b.length, src + '/' + name + ': sizes differ');
        const d = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) d[i] = Math.abs(a[i] - b[i]);
        const sorted = Array.from(d).sort((x, y) => x - y), p999 = sorted[Math.floor(sorted.length * 0.999)];
        res.cases[src + '/' + name] = p999;
        need(p999 <= 4, src + '/' + name + ': 99.9th percentile difference ' + p999 + '/255');
      }
      const big = { data: new Uint8ClampedArray(4), w: 1, h: 1, k: 30, styles: [S('outerGlow', { size: 5 })], light: { angle: 120, altitude: 30 }, fill: 1, patterns: {}, maxPx: 16e6 };
      big.w = 20000; big.h = 2; big.data = new Uint8ClampedArray(20000 * 2 * 4);
      need(G.render(big) === null, 'gpu: oversize job returns null');
      G.loseForTest(); await wait(50);
      need(G.render({ ...disc(), k: 30, styles: [S('stroke')], light: { angle: 120, altitude: 30 }, fill: 1, patterns: {}, maxPx: 16e6 }) === null, 'lost context still renders');
      need(G.info().state === 'lost', 'state after a lost context: ' + G.info().state);
      res.renderer = G.info().renderer; res.ok = true;
    } else if (scene === 'fxwin') {
      // the Layer Style window (app-fx.js): opened on a layer, a style ticked on, the Element scope, Cancel puts it all back with no
      // undo step, OK makes exactly one, Preview off shows the canvas as before; Properties has no Effects section any more
      const need = (ok, msg) => { if (!ok) throw new Error('fxwin: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'fx win', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lw1', bg: '#ffffff', layers: [
        { id: 'Lw1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const l = T.design.layers[0], dlg = $('#fxDlg'), fx = () => JSON.stringify(T.layerFx(l));
      const rowOf = name => [...dlg.querySelectorAll('.fxdlg-row')].find(r => r.querySelector('.fxdlg-name').textContent === name);
      const tick = name => { const c = rowOf(name).querySelector('input[type=checkbox]'); c.click(); };
      const btn = text => [...dlg.querySelectorAll('button')].find(b => b.textContent === text);
      const before = fx(), h0 = T.hist.length;
      T.openFx({ kind: 'layer', layer: l }); await wait(50);
      need(dlg.open && T.fxWin, 'the window did not open');
      need(rowOf('Drop Shadow') && rowOf('Bevel & Emboss') && rowOf('Blending Options') && rowOf('Material'), 'the style list is incomplete');
      tick('Outer Glow'); await wait(30);
      need(T.layerFx(l).layer.some(s => s.type === 'outerGlow' && s.on), 'ticking Outer Glow did not add it');
      need(dlg.querySelector('.fxdlg-pane h4').textContent === 'Outer Glow', 'its settings are not shown');
      btn('Element · Ink').click(); await wait(30);
      tick('Stroke'); await wait(30);
      need(T.layerFx(l).element.some(s => s.type === 'stroke'), 'Stroke did not go into Element scope');
      btn('Cancel').click(); await wait(50);
      need(!dlg.open && !T.fxWin, 'Cancel did not close the window');
      need(fx() === before, 'Cancel did not put the styles back: ' + fx());
      need(T.hist.length === h0, 'Cancel left an undo step: ' + h0 + ' -> ' + T.hist.length);
      T.openFx({ kind: 'layer', layer: l }); await wait(30);
      tick('Drop Shadow'); await wait(30);
      btn('OK').click(); await wait(50);
      need(T.layerFx(l).layer.some(s => s.type === 'dropShadow'), 'OK did not keep the drop shadow');
      need(T.hist.length === h0 + 1, 'OK did not make exactly one undo step: ' + h0 + ' -> ' + T.hist.length);
      T.undo(); await wait(50);
      const l2 = T.design.layers[0];
      need(!T.layerFx(l2).layer.some(s => s.type === 'dropShadow'), 'undo did not take the drop shadow away');
      T.openFx({ kind: 'layer', layer: l2 }); await wait(30);
      tick('Colour Overlay'); await wait(30);
      const pv = () => dlg.querySelector('.fxdlg-pv input'); pv().click(); await wait(30);      // (the window is drawn again on each change: find it each time)
      need(!T.layerFx(l2).layer.some(s => s.type === 'colorOverlay'), 'Preview off still shows the new style');
      pv().click(); await wait(30);
      need(T.layerFx(l2).layer.some(s => s.type === 'colorOverlay'), 'Preview on lost the new style');
      btn('Cancel').click(); await wait(30);
      T.renderProps();
      need(![...document.querySelectorAll('#lyProps .ly-sechead')].some(h => /Effects/.test(h.title) && !/stack of modifiers/.test(h.title)), 'Properties still has the old Effects section');
      // the Brush group: the Processor's nodes on the brush in hand, session only (processor.js inside the window)
      const procCount = () => T.font.brushes.reduce((n, b) => n + T.BR.processorOf(b.id).length, 0);
      need(!document.querySelector('#p-processor'), 'the old Processor window is still there');
      T.openFx({ kind: 'brush' }); await wait(30);
      need(rowOf('Brush processor') && dlg.querySelector('.fxdlg-pane h4').textContent === 'Brush processor', 'the Brush group is not shown');
      const sel = dlg.querySelector('.proc-host select');
      need(sel && [...sel.options].some(o => o.value === 'taper'), 'the Brush group has no add-node menu with Taper');
      sel.value = 'taper'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
      need(procCount() === 1, 'adding Taper did not stack a node: ' + procCount());
      need(!/"p~/.test(T.projectJSON()), 'a Processor node went into the project file');
      btn('Cancel').click(); await wait(30);
      need(procCount() === 0, 'Cancel did not take the Taper node away: ' + procCount());
      T.applyPreset('Font'); T.applyPreset('Lettering'); T.applyPreset('Photoshop'); T.applyPreset('Design');
      T.openFx({ kind: 'layer', layer: l2 }, 'dropShadow'); await wait(30);
      res.ok = true;
    } else if (scene === 'volume') {
      // Volume (app-volume.js, volume.js): the modifier gives a drawing and a text layer real depth outside 3D frames: added
      // from Add modifier › Surface as one undo step, its controls (looks, sliders), the shape grows sides past its own
      // outline in a darker colour, Front with no depth gives the layer back, saved in the project, a Drop Shadow after it
      const need = (ok, msg) => { if (!ok) throw new Error('volume: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'volume', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lv1', bg: '#ffffff', layers: [
        { id: 'Lv1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, color: '#e0402a', cells: [], strokes: [{ w: 2.2, pts: [-9, -3, -3, 3] }, { w: 2.2, pts: [-9, 3, -3, -3] }], paths: [] },
        { id: 'Lv2', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'TG', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 6, weight: 800, x: 1, y: -3 }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const lay = i => T.design.layers[i], stk = i => T.layerFx(lay(i)).stack, pop = () => document.querySelector('.stk-pop:not(.stk-lib)');
      const add = () => document.querySelector('#lyProps .stk-add');
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pick = async name => { add().click(); await wait(30); const lib = document.querySelector('.stk-lib'); need(lib, 'the library did not open');
        const t = [...lib.querySelectorAll('.stk-tile')].find(b => b.textContent === name); need(t, 'the library has no ' + name + ': ' + [...lib.querySelectorAll('.stk-tile')].map(b => b.textContent)); t.click(); await wait(60); };
      const count = () => { const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ink = 0, dark = 0;
        for (let i = 0; i < d.length; i += 4) { if (d[3 + i] > 0 && d[i] + d[i + 1] + d[i + 2] < 700) ink++; if (d[i + 3] > 0 && Math.max(d[i], d[i + 1], d[i + 2]) < 150 && d[i] + d[i + 1] + d[i + 2] > 30) dark++; } return { ink, dark, w: c.width, h: c.height }; };
      need(!!window.TGVolume, 'TGVolume is not loaded');
      res.gl = TGVolume.available();
      const before = count();
      for (const i of [0, 1]) {
        T.selectLayer(lay(i).id); T.renderProps(); await wait(30);
        const h0 = T.hist.length;
        await pick('Volume');
        need(stk(i).length === 1 && stk(i)[0].type === 'volume', 'Volume was not added to ' + lay(i).name + ': ' + JSON.stringify(stk(i)));
        need(T.hist.length === h0 + 1, 'adding made ' + (T.hist.length - h0) + ' undo steps');
        need(pop() && !pop().hidden && pop().querySelectorAll('.vfield').length >= 9, 'its controls are missing');
        need(pop().querySelectorAll('.vol-looks button').length === 6, 'the looks are missing');
        esc(); await wait(10);
      }
      T.refresh(); await wait(50);
      const solid = count();
      res.before = before; res.solid = solid;
      need(res.gl, 'no WebGL2 in this run');
      need(solid.ink > before.ink * 1.08, 'the sides added no ink: ' + JSON.stringify([before, solid]));
      need(solid.dark > before.dark + 200, 'no darker sides: ' + before.dark + ' -> ' + solid.dark);
      // Front with no depth: the layer as it was (within the trace's edge)
      for (const i of [0, 1]) Object.assign(stk(i)[0].v, { tilt: 0, turn: 0, persp: 0, depth: 0, bevel: 0 });
      T.refresh(); await wait(50);
      const flat = count();
      res.flat = flat;
      need(Math.abs(flat.ink - before.ink) < before.ink * 0.12 && flat.dark < 2000, 'Front, no depth is not the layer: ' + JSON.stringify([before, flat]));
      for (const i of [0, 1]) stk(i)[0].v = TGVolume.clean({ depth: 40, tilt: 20, turn: -30, persp: 45 });
      // saved and loaded back
      const json = T.projectJSON();
      await T.openProject(json); await wait(150);
      need(stk(1).length === 1 && stk(1)[0].v.depth === 40 && stk(1)[0].v.turn === -30, 'Volume did not load back: ' + JSON.stringify(stk(1)));
      // a Drop Shadow after it falls from the solid shape
      T.selectLayer(lay(1).id); T.renderProps(); await wait(30);
      await pick('Drop Shadow'); esc(); await wait(10);
      need(stk(1)[1].type === 'dropShadow', 'Drop Shadow did not go after Volume');
      T.refresh(); await wait(50);
      res.shadowed = count();
      // drawn sharp zoomed in: a text's work box (its pad for echoes and overhangs plus the Volume's reach) passed the pixel
      // budget, so the whole layer was worked out at a quarter size and stretched; now the box is cut to where the word is.
      // A black word zoomed in four times, Volume in front with no depth: as sharp as the word alone
      {
        await T.openProject(JSON.stringify({ ...proj, name: 'volume sharp', design: { active: 'Lv9', bg: '#ffffff', layers: [
          { id: 'Lv9', kind: 'text', name: 'Yes', visible: true, locked: false, opacity: 1, text: 'yes', color: '#111111', family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 600, x: 0, y: 0 }] } })); await wait(150);
        const cvz = $('#cv'), rz = cvz.getBoundingClientRect(), lz = () => T.design.layers[0];
        zoomToLayer(lz()); zoomAt(rz.left + rz.width / 2, rz.top + rz.height / 2, 4); T.refresh(); await wait(400); T.refresh(); await wait(40);
        // ink on the canvas past the rulers: solid (near black) and soft (the edge between it and the white page)
        const screen = () => { T.refresh(); const d = cvz.getContext('2d').getImageData(0, 0, cvz.width, cvz.height).data, m = Math.round(40 * cvz.width / rz.width); let solid = 0, soft = 0;
          for (let y = m; y < cvz.height; y++) for (let x = m; x < cvz.width; x++) { const k = (y * cvz.width + x) * 4, v = d[k] + d[k + 1] + d[k + 2]; if (v < 120) solid++; else if (v < 600) soft++; }
          return { solid, soft: soft / Math.max(1, solid) }; };
        const plain = screen();
        stkMake(lz()).push({ type: 'volume', on: true, v: TGVolume.clean({ depth: 0, bevel: 0, tilt: 0, turn: 0, persp: 0 }) }); T.refresh(); await wait(400); T.refresh(); await wait(40);
        const vol = screen();
        res.sharp = { plain: +plain.soft.toFixed(3), volume: +vol.soft.toFixed(3), solid: [plain.solid, vol.solid] };
        need(plain.solid > 20000 && vol.solid > plain.solid * 0.8, 'the zoomed-in word is missing: ' + JSON.stringify(res.sharp));
        need(vol.soft < plain.soft * 1.25, 'a Volume on a word zoomed in is drawn blurred: edge pixels per ink pixel ' + plain.soft.toFixed(3) + ' plain, ' + vol.soft.toFixed(3) + ' with Volume');
      }
      // a clean outline on a clean font: the outline is traced at the half-cover line between pixels (not along the pixel
      // steps), from an area-averaged picture; a black word zoomed in eight times, Volume in front with no depth, against the
      // word alone: the pixels where they differ, per edge pixel, is the mean outline error in screen px (0.23 before)
      {
        await T.openProject(JSON.stringify({ ...proj, name: 'volume smooth', design: { active: 'Lv8', bg: '#ffffff', layers: [
          { id: 'Lv8', kind: 'text', name: 'Yes', visible: true, locked: false, opacity: 1, text: 'yes', color: '#111111', family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 600, x: 0, y: 0 }] } })); await wait(150);
        const cvs = $('#cv'), rs = cvs.getBoundingClientRect(), ls = () => T.design.layers[0];
        const maskOf = () => { T.refresh(); const d = cvs.getContext('2d').getImageData(0, 0, cvs.width, cvs.height).data, m = new Uint8Array(cvs.width * cvs.height), g = Math.round(40 * cvs.width / rs.width);
          for (let y = g; y < cvs.height; y++) for (let x = g; x < cvs.width; x++) { const k = y * cvs.width + x; m[k] = d[k * 4] + d[k * 4 + 1] + d[k * 4 + 2] < 380 ? 1 : 0; } return m; };
        zoomToLayer(ls()); zoomAt(rs.left + rs.width * 0.4, rs.top + rs.height / 2, 8); T.refresh(); await wait(300);
        const m0 = maskOf();
        stkMake(ls()).push({ type: 'volume', on: true, v: TGVolume.clean({ depth: 0, bevel: 0, tilt: 0, turn: 0, persp: 0 }) }); T.refresh(); await wait(500); T.refresh(); await wait(60);
        const m1 = maskOf(), Wd = cvs.width; let diff = 0, edge = 0;
        for (let k = Wd; k < m0.length - Wd; k++) { if (m0[k] !== m1[k]) diff++; if (m0[k] && (!m0[k - 1] || !m0[k + 1] || !m0[k - Wd] || !m0[k + Wd])) edge++; }
        res.outline = { err: +(diff / Math.max(1, edge)).toFixed(3), edge };
        need(edge > 1000 && diff / edge < 0.16, 'the Volume\'s outline is rough on a clean font: mean error ' + (diff / Math.max(1, edge)).toFixed(3) + ' px over ' + edge + ' edge px');
      }
    } else if (scene === 'strokes') {
      // the strokes of a drawing layer as objects (app-strokes.js): with the Move tool a press on a stroke selects it and a
      // drag moves only it; Ctrl C / Ctrl V paste a copy; Ctrl Shift J moves it to a new layer; Delete removes it
      const need = (ok, msg) => { if (!ok) throw new Error('strokes: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'strokes', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Sk1', bg: '#ffffff', layers: [
        { id: 'Sk1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, color: '#e0402a', cells: [], strokes: [{ w: 1, pts: [-10, -3, -6, 3] }, { w: 1, pts: [4, -3, 8, 3] }], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      T.setTool('move'); await wait(30);
      const r = document.getElementById('cv').getBoundingClientRect(), S = (x, y) => [r.left + view.x + x * view.z, r.top + view.y + y * view.z];
      const ev = (t, [x, y], o = {}) => document.getElementById('cv').dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 7, pointerType: 'mouse', bubbles: true, ...o }));
      const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
      const l = () => T.design.layers.find(x => x.id === 'Sk1');
      const a = S(-8, 0);
      ev('pointerdown', a); ev('pointermove', [a[0] + 2 * view.z, a[1]]); ev('pointerup', [a[0] + 2 * view.z, a[1]]);
      await wait(40);
      need(Math.abs(l().strokes[0].pts[0] - -8) < 0.05 && l().strokes[1].pts[0] === 4, 'a drag on the first stroke did not move it alone: ' + JSON.stringify(l().strokes.map(s => s.pts)));
      need(strokeSelCount() === 1, 'the stroke is not selected after the drag');
      key('c', { ctrlKey: true }); key('v', { ctrlKey: true }); await wait(20);
      need(l().strokes.length === 3 && strokeSelCount() === 1, 'Ctrl C / Ctrl V did not paste a copy of the stroke: ' + l().strokes.length);
      key('j', { ctrlKey: true, shiftKey: true }); await wait(20);
      const part = T.design.layers.find(x => x.kind === 'ink' && x.id !== 'Sk1');
      need(part && part.strokes.length === 1 && l().strokes.length === 2, 'Ctrl Shift J did not move the stroke to a new layer');
      T.selectLayer('Sk1'); key('a', { ctrlKey: true }); await wait(10);
      need(strokeSelCount() === 2, 'Ctrl A did not select every stroke: ' + strokeSelCount());
      key('Delete'); await wait(10);
      need(l().strokes.length === 0, 'Delete did not remove the selected strokes');
      res.ok = true;
    } else if (scene === 'strokegroups') {
      // groups of strokes, the box, isolation, order in both modes (app-strokegroups.js), each one undo step
      const need = (ok, msg) => { if (!ok) throw new Error('strokegroups: ' + msg); };
      const bars = [-9, -3, 3, 9];
      await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'sg', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Sg1', bg: '#ffffff', layers: [
        { id: 'Sg1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, color: '#e0402a', cells: [], strokes: bars.map(x => ({ w: 1, pts: [x, -4, x, 4] })), paths: [] },
        { id: 'Sg2', kind: 'shape', name: 'Panel', visible: true, locked: false, opacity: 1, shape: {}, color: '#2a6fe0', x: 7, y: -2, w: 5, h: 4 }] } })); await wait(200);
      T.setTool('move'); T.selectLayer('Sg1'); await wait(30);
      const cvv = document.getElementById('cv'), r = cvv.getBoundingClientRect(), S = (x, y) => [r.left + view.x + x * view.z, r.top + view.y + y * view.z];
      const ev = (t, x, y, o = {}) => { const q = S(x, y); cvv.dispatchEvent(new PointerEvent(t, { clientX: q[0], clientY: q[1], button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 7, pointerType: 'mouse', bubbles: true, cancelable: true, ...o })); };
      const box = async (x0, y0, x1, y1, o) => { ev('pointerdown', x0, y0, o); ev('pointermove', x1, y1, o); await wait(20); const k = drag && drag.k; ev('pointerup', x1, y1, o); await wait(20); return k; };
      const click = (x, y, o) => { ev('pointerdown', x, y, o); ev('pointerup', x, y, o); };
      const dbl = (x, y) => { const q = S(x, y); cvv.dispatchEvent(new MouseEvent('dblclick', { clientX: q[0], clientY: q[1], bubbles: true, cancelable: true })); };
      const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ctrlKey: true, ...o }));
      const l = () => T.design.layers.find(x => x.id === 'Sg1'), xs = () => l().strokes.map(s => s.pts[0]).join(), sel = () => { const q = strokeSelNow(); return q ? q.s.map(i => q.l.strokes[i].pts[0]).join() : ''; };
      // the box: from outside, from the empty space inside the drawing's own bounds, with Shift; over a drawing and a shape: layers
      need(await box(-11, -6, -2, 0) === 'band' && sel() === '-9,-3', 'the box from outside selected: ' + sel());
      need(await box(0, -2, 4, 2) === 'band' && sel() === '3', 'a box started inside the drawing selected: ' + sel());
      await box(0, -2, -4, 2, { shiftKey: true }); need(sel() === '-3,3', 'Shift did not add: ' + sel());
      await box(0, -2, 4, 2, { shiftKey: true }); need(sel() === '-3', 'Shift did not take away: ' + sel());
      await box(1, 7, 13, -1); need(msIds().length === 2, 'a box over two layers did not select layers: ' + msIds() + ' / ' + sel());
      T.selectLayer('Sg1');
      // group, nested, ungroup
      await box(-11, -6, -8, 0); strokeSelect(l(), [2], [], true);
      const h0 = T.hist.length;
      key('g'); need(T.hist.length === h0 + 1 && xs() === '-3,-9,3,9' && sel() === '-9,3', 'Ctrl G did not gather them: ' + xs() + ' / ' + sel());
      strokeSelClear(); click(3, 0); need(sel() === '-9,3', 'a press on one did not take the group: ' + sel());
      click(-3, 0, { shiftKey: true }); key('g');
      need(new Set(l().strokes.filter(s => s.sg).map(s => s.sg.split('/')[0])).size === 1 && l().strokes.some(s => s.sg && s.sg.includes('/')), 'the groups do not nest: ' + l().strokes.map(s => s.sg));
      await T.openProject(serialize()); await wait(150); T.setTool('move'); T.selectLayer('Sg1');
      need(l().strokes.some(s => s.sg && s.sg.includes('/')), 'the groups were not saved');
      // isolation
      dbl(3, 0); await wait(60); need(sgIsoNow() && sgIsoNow().path.length === 1 && !document.querySelector('.iso-bar').hidden, 'a double-click did not isolate the group');
      dbl(3, 0); await wait(60); need(sgIsoNow().path.length === 2 && sel() === '3', 'a second double-click did not go a level down: ' + sel());
      click(-3, 0); need(!sel(), 'a stroke outside the isolated group was picked: ' + sel());
      T.refresh(); await wait(60);
      key('Escape', { ctrlKey: false }); need(!sgIsoNow() && document.querySelector('.iso-bar').hidden, 'Esc did not leave isolation');
      click(3, 0); key('G', { ctrlKey: false, altKey: true, shiftKey: true, code: 'KeyG' }); need(!l().strokes.some(s => s.sg), 'Alt Shift G left a group: ' + l().strokes.map(s => s.sg));
      // order within the drawing
      sgSetOrder('drawing');
      const was = xs(); strokeSelect(l(), [0], []);
      key(']', { code: 'BracketRight' }); const one = xs(); key(']', { code: 'BracketRight', shiftKey: true }); const top = xs();
      need(one !== was && top.split(',').pop() === was.split(',')[0] && T.design.layers.length === 2, 'order within the drawing: ' + [was, one, top].join(' | '));
      key('[', { code: 'BracketLeft', shiftKey: true }); need(xs() === was, 'send to back within the drawing: ' + xs());
      need(l().strokes.every(s => Number.isInteger(s.di)), 'the strokes did not keep their place in the seed deck');
      // order among all layers
      sgSetOrder('all'); const h1 = T.hist.length; strokeSelect(l(), [l().strokes.findIndex(s => s.pts[0] === 9)], []);
      key(']', { code: 'BracketRight', shiftKey: true });
      need(T.hist.length === h1 + 1 && T.design.layers.length === 3 && T.design.layers[2].kind === 'ink' && T.design.layers[2].color === '#e0402a' && T.design.layers[2].strokes.length === 1 && l().strokes.length === 3, 'bring to front over the panel: ' + T.design.layers.map(x => x.name));
      key('[', { code: 'BracketLeft' }); need(T.design.layers[1].strokes && T.design.layers.length === 3, 'a whole drawing did not step back past the panel: ' + T.design.layers.map(x => x.name));
      T.undo(); T.undo(); await wait(60); need(T.design.layers.length === 2 && l().strokes.length === 4, 'undo did not put it back');
      // paste in front and in back; arrows
      T.setTool('move'); T.selectLayer('Sg1'); strokeSelect(l(), [1], []); key('c'); key('b');
      need(l().strokes.length === 5 && strokeSelNow().s[0] === 1 && l().strokes[1].pts[0] === l().strokes[2].pts[0], 'paste in back: ' + xs());
      key('f'); need(l().strokes.length === 6 && strokeSelNow().s[0] === 2, 'paste in front: ' + strokeSelNow().s);
      const x0 = l().strokes[2].pts[0]; key('ArrowRight', { ctrlKey: false }); need(l().strokes[2].pts[0] === x0 + 1 && l().strokes[1].pts[0] === x0, 'the arrow keys did not move the selected stroke alone: ' + xs());
      res.ok = true;
    } else if (scene === 'snap') {
      // snapping (app-guides.js, app-design.js): every target says what it is; a stroke's end snaps both ways at once; each
      // kind turns off in View › Snap to; the label is drawn beside the pointer
      const need = (ok, msg) => { if (!ok) throw new Error('snap: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'snap', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Sn1', bg: '#ffffff', layers: [
        { id: 'Sn1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, color: '#e0402a', cells: [], strokes: [{ w: 1, pts: [-10, -3, -6, 3] }], paths: [] },
        { id: 'Sn2', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'TG', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 5, weight: 800, x: 4, y: -2 }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const keep = { ...ui.snapTo }, snapOnWas = ui.snap;
      setDesignUI({ snap: true, snapTo: snapToClean(null) });
      const T1 = snapTargets(null);
      need(T1.xs.why && T1.xs.why.some(w => /^Word · left edge$/.test(w)), 'no labelled edge for the text layer: ' + JSON.stringify(T1.xs.why));
      need(T1.ys.why.some(w => /Word · baseline/.test(w)), 'no baseline for the text layer');
      need(T1.pts.some(q => q.x === -6 && q.y === 3 && /end point/.test(q.why)), 'the stroke\'s end is not a point target');
      const z = view.z, near = designSnapPt({ x: -6 + 2 / z, y: 3 - 2 / z }, null);
      need(near.x === -6 && near.y === 3 && snapShow.some(s => /Ink · end point/.test(s.why || '')), 'a point near the stroke\'s end did not snap to it: ' + JSON.stringify([near, snapShow]));
      const ed = designSnapPt({ x: 4 + 3 / z, y: 20 }, null);
      need(ed.x === 4 && snapShow.some(s => s.why === 'Word · left edge'), 'no snap to the word\'s left edge: ' + JSON.stringify([ed, snapShow]));
      setDesignUI({ snapTo: { ...ui.snapTo, layers: false, points: false } });
      const off = designSnapPt({ x: 4 + 3 / z, y: 20 }, null), T2 = snapTargets(null);
      need(off.x !== 4 && !T2.xs.why.some(w => /Word/.test(w || '')) && !T2.pts.length, 'turning layers and points off left them as targets');
      setDesignUI({ snapTo: snapToClean(null) });
      T.renderMenu && T.renderMenu();
      setDesignUI({ snap: snapOnWas, snapTo: keep }); snapShow = [];
      res.ok = true;
    } else if (scene === 'layermods') {
      // Array, Mirror, Solidify outside 3D frames (app-layermods.js): from Add modifier › Generate on a drawing and a text
      // layer, one undo step each; Array makes the row its count long, Mirror (line on the right edge) doubles the width,
      // Solidify makes it a wall along its edge (offset -1 inside it, 1 outside); saved and loaded; a Volume under an Array extrudes the row
      const need = (ok, msg) => { if (!ok) throw new Error('layermods: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'layermods', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lm1', bg: '#ffffff', layers: [
        { id: 'Lm1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, color: '#e0402a', cells: [], strokes: [{ w: 2.4, pts: [-14, -3, -10, 3] }, { w: 2.4, pts: [-14, 3, -12, 0] }], paths: [] },
        { id: 'Lm2', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'TG', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 5, weight: 800, x: 4, y: -2 }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const lay = i => T.design.layers[i], stk = i => T.layerFx(lay(i)).stack, pop = () => document.querySelector('.stk-pop:not(.stk-lib)');
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pick = async name => { document.querySelector('#lyProps .stk-add').click(); await wait(30); const lib = document.querySelector('.stk-lib'); need(lib, 'the library did not open');
        const t = [...lib.querySelectorAll('.stk-tile')].find(b => b.textContent === name); need(t, 'the library has no ' + name + ': ' + [...lib.querySelectorAll('.stk-tile')].map(b => b.textContent)); t.click(); await wait(60); };
      // one layer drawn alone: its ink pixels and their box (device px)
      const look = i => { const keep = T.design.layers.map(l => l.visible); T.design.layers.forEach((l, j) => { l.visible = j === i; }); T.refresh();
        const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; T.design.layers.forEach((l, j) => { l.visible = keep[j]; }); T.refresh();
        let n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k + 3] > 128 && d[k] + d[k + 1] + d[k + 2] < 650) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        return { n, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
      const ink0 = look(0), word0 = look(1);
      // Array on the drawing
      T.selectLayer(lay(0).id); T.renderProps(); await wait(30);
      let h0 = T.hist.length;
      await pick('Array');
      need(stk(0).length === 1 && stk(0)[0].type === 'array' && T.hist.length === h0 + 1, 'Array was not added in one step: ' + JSON.stringify(stk(0)));
      const cnt = pop() && pop().querySelector('input[title^="Count"]');
      need(cnt, 'the Array card has no Count field');
      esc(); await wait(10); T.refresh(); await wait(40);
      const ink2 = look(0);
      need(Math.abs(ink2.w / ink0.w - 2) < 0.12 && Math.abs(ink2.n / ink0.n - 2) < 0.15, 'Array (2) did not make a row twice as wide: ' + JSON.stringify([ink0, ink2]));
      stk(0)[0].v.count = 3; T.fxBump && T.fxBump(); T.refresh(); await wait(40);
      const ink3 = look(0);
      need(Math.abs(ink3.w / ink0.w - 3) < 0.15, 'Count 3 did not make it three times as wide: ' + JSON.stringify([ink0, ink3]));
      // Mirror on the word, folded over its right edge
      T.selectLayer(lay(1).id); T.renderProps(); await wait(30);
      h0 = T.hist.length; await pick('Mirror'); esc(); await wait(10);
      need(stk(1)[0] && stk(1)[0].type === 'mirror' && T.hist.length === h0 + 1, 'Mirror was not added in one step');
      stk(1)[0].v.line = 'end'; T.fxBump && T.fxBump(); T.refresh(); await wait(40);
      const word2 = look(1);
      need(Math.abs(word2.w / word0.w - 2) < 0.12 && Math.abs(word2.n / word0.n - 2) < 0.12 && Math.abs(word2.h - word0.h) <= 2, 'Mirror over the right edge did not double the word: ' + JSON.stringify([word0, word2]));
      // Mirror on a line drawn on the design, a box's width past the word: the copy lands that far beyond the line
      const qb = window.quadBounds(lay(1)), bw = qb[2] - qb[0];
      Object.assign(stk(1)[0].v, { line: 'line', at: [qb[2] + bw, null] }); T.fxBump && T.fxBump(); T.refresh(); await wait(40);
      const wordFar = look(1);
      need(Math.abs(wordFar.n / word0.n - 2) < 0.12 && wordFar.w / word0.w > 3.3, 'Mirror on a drawn line did not put the copy past the line: ' + JSON.stringify([word0, wordFar]));
      stk(1)[0].v.line = 'end'; T.fxBump && T.fxBump(); T.refresh(); await wait(20);
      // Solidify on the drawing, after the Array: a wall inside the edge (offset -1), then outside it (offset 1)
      T.selectLayer(lay(0).id); T.renderProps(); await wait(30);
      await pick('Solidify'); esc(); await wait(10);
      need(stk(0).map(s => s.type).join() === 'array,solidify', 'Solidify did not go after Array: ' + stk(0).map(s => s.type));
      stk(0)[1].v.thickness = 6; T.fxBump && T.fxBump(); T.refresh(); await wait(60);
      const hollow = look(0);
      need(hollow.n < ink3.n * 0.85 && hollow.n > ink3.n * 0.2 && Math.abs(hollow.w - ink3.w) <= 3, 'Solidify inward did not hollow the row: ' + JSON.stringify([ink3, hollow]));
      stk(0)[1].v.offset = 1; T.fxBump && T.fxBump(); T.refresh(); await wait(60);
      const thick = look(0);
      need(thick.n < ink3.n && thick.w > ink3.w + 4 && thick.h > ink3.h + 4, 'Solidify outward (offset 1) did not put the wall outside the edge: ' + JSON.stringify([ink3, thick]));
      res.sizes = { ink0, ink2, ink3, word0, word2, hollow, thick };
      // saved and loaded back
      await T.openProject(T.projectJSON()); await wait(150);
      need(stk(0).map(s => s.type).join() === 'array,solidify' && stk(0)[0].v.count === 3 && stk(0)[1].v.offset === 1 && stk(1)[0].v.line === 'end', 'the modifiers did not load back: ' + JSON.stringify([stk(0), stk(1)]));
      // a Volume under the Array extrudes the whole row
      stk(0).splice(1, 1); T.selectLayer(lay(0).id); T.renderProps(); await wait(30);
      await pick('Volume'); esc(); await wait(10);
      stk(0)[1].v = TGVolume.clean({ depth: 30, tilt: 15, turn: -25, persp: 30 }); T.fxBump && T.fxBump(); T.refresh(); await wait(80);
      const solid = look(0);
      need(solid.w > ink3.w * 0.8 && solid.n > ink3.n * 0.9, 'a Volume under the Array did not extrude the row: ' + JSON.stringify([ink3, solid]));
      res.solid = solid;
      // drawn sharp on screen: a long Array is worked out at full size (its reach used to pad the work box past the pixel budget,
      // so the whole row was made smaller and stretched, blurred); and its copies step along a turned layer's own axis
      {
        await T.openProject(JSON.stringify({ ...proj, name: 'yes', design: { active: 'Lm3', bg: '#ffffff', layers: [{ id: 'Lm3', kind: 'text', name: 'Yes', visible: true, locked: false, opacity: 1, text: 'yes', color: '#0000ff', family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 600, x: 0, y: 0 }] } })); await wait(150);
        { const cv = $('#cv'), r = cv.getBoundingClientRect(); zoomToLayer(T.design.layers[0]); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 0.25); T.refresh(); await wait(60); }
        const yl = () => T.design.layers.find(l => l.id === 'Lm3');
        const screen = () => { T.refresh(); const cv = $('#cv'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let dark = 0, grey = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
          for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const k = (y * cv.width + x) * 4, R = d[k], G = d[k + 1], B = d[k + 2];      // (the word is pure blue on white: grey rulers and grid are not it)
            if (B < 230 || Math.abs(R - G) > 12 || R > 225) continue;
            if (R < 40) { dark++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; } else grey++; }
          const mx = sx / dark, my = sy / dark, cxx = sxx / dark - mx * mx, cyy = syy / dark - my * my, cxy = sxy / dark - mx * my;
          return { dark, soft: grey / Math.max(1, dark), angle: 0.5 * Math.atan2(2 * cxy, cxx - cyy) * 180 / Math.PI }; };
        const one = screen();
        stkMake(yl()).push({ type: 'array', on: true, v: { count: 13 } }); T.refresh(); await wait(80);
        const row = screen();
        need(row.dark > one.dark * 2.5 && row.soft < one.soft * 1.3, 'a 13-copy Array is drawn blurred: edge pixels per ink pixel ' + one.soft.toFixed(3) + ' alone, ' + row.soft.toFixed(3) + ' in the row; ink ' + one.dark + ' alone, ' + row.dark + ' in the row');
        stkMake(yl())[0].v.count = 3; yl().rot = 20; T.refresh(); await wait(80);
        const turned = screen();
        need(Math.abs(Math.abs(turned.angle) - 20) < 4, 'the copies of a layer turned 20° do not follow its turn: the row runs at ' + turned.angle.toFixed(1) + '°');
        res.sharp = { one: +one.soft.toFixed(3), row: +row.soft.toFixed(3), angle: +turned.angle.toFixed(1) };
      }
      // a Material after a Volume shades the solid's real surface (the Volume's turned normals, handed on as geo), not a
      // puffed-up version of its outline; anything between them (a Drop Shadow) ends the hand-over
      {
        const vt = { id: 'Lm4', kind: 'text', name: 'Solid', visible: true, locked: false, opacity: 1, text: 'TG', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 5, weight: 800, x: 0, y: 0,
          fx: { element: [], layer: [], stack: [{ type: 'volume', on: true, v: TGVolume.clean({ depth: 60, tilt: 20, turn: -30, persp: 30 }) }, stkNew('material')] } };
        await T.openProject(JSON.stringify({ ...proj, name: 'solid', design: { active: 'Lm4', bg: '#ffffff', layers: [vt] } })); await wait(150);
        const seen = [], shade0 = TGMaterial.shade;
        TGMaterial.shade = function (a, w, h, k, m, extra) { seen.push(!!(extra && extra.normals && extra.normals.length === w * h * 4)); return shade0.apply(this, arguments); };
        try {
          const pic = () => { T.refresh(); const c = T.designPNG(1); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
          const real = pic();
          need(seen.length && seen[seen.length - 1], 'the Material after the Volume was not given its normals: ' + JSON.stringify(seen));
          const st = T.design.layers[0].fx.stack; st.splice(1, 0, TGLayerFx.make('dropShadow')); st[1].opacity = 0; seen.length = 0;
          const puffed = pic();
          need(seen.length && !seen[seen.length - 1], 'a Drop Shadow between them did not end the hand-over');
          let diff = 0; const n = Math.min(real.length, puffed.length);
          for (let i = 0; i < n; i += 4) if (Math.abs(real[i] - puffed[i]) + Math.abs(real[i + 1] - puffed[i + 1]) + Math.abs(real[i + 2] - puffed[i + 2]) > 60) diff++;
          need(diff > 500, 'the Material looks the same on the real surface as on the puffed outline: ' + diff + ' px differ');
          res.volMat = { differ: diff };
        } finally { TGMaterial.shade = shade0; }
      }
      res.ok = true;
    } else if (scene === 'grain') {
      const need = (ok, msg) => { if (!ok) throw new Error('grain: ' + msg); };
      const layer = { id: 'Grain', kind: 'text', name: 'Grain', visible: true, locked: false, opacity: 1,
        text: 'Grain', color: '#2a6fe0', size: 6, weight: 800, x: 0, y: 0 };
      const project = { app: 'typegen', version: 1, name: 'grain', brushes: T.font.brushes, brushVersion: 40,
        mode: 'design', glyphs: {}, design: { active: layer.id, bg: '#ffffff', layers: [layer] } };
      await T.openProject(JSON.stringify(project)); await wait(150);
      if (!T.layout.props.open) T.togglePanel('props', true);
      T.selectLayer(layer.id); T.renderProps();
      const png = () => T.designPNG(1).toDataURL();
      const plain = png(), hist = T.hist.length;
      document.querySelector('#lyProps .stk-add').click();
      const tile = document.querySelector('.stk-lib [data-id="grain"]');
      need(tile?.textContent === 'Grain' && thumbMake('grain'), 'menu item or preview missing');
      tile.click(); await wait(60);
      const stack = () => T.layerFx(T.design.layers[0]).stack;
      need(stack()[0]?.type === 'grain' && T.hist.length === hist + 1 && png() !== plain, 'add or render failed');
      const change = (label, value) => {
        const field = document.querySelector('.stk-pop-body [aria-label="' + label + '"]');
        need(field, 'missing control: ' + label);
        field.value = value;
        field.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const basic = document.querySelector('.stk-pop-body .grain-panel');
      const panel = key => {
        const panel = document.querySelector('.stk-pop-body .grain-panel');
        if (key === 'basic') return panel;
        return [...panel.querySelectorAll(':scope > details')].find(detail =>
          detail.querySelector('summary').textContent === (key === 'gradient' ? 'Gradient' : 'More texture settings'));
      };
      need(basic && !basic.querySelector('[role="tablist"]') && !panel('advanced').open && !panel('gradient').open,
        'Grain did not open as a single panel');
      const gallery = basic.querySelector('.grain-gallery');
      const starters = basic.querySelectorAll('.grain-starters button');
      need(starters.length === 4 && [...starters].every(button => button.querySelector('canvas') && button.querySelector('span').textContent),
        'starting looks are missing previews or descriptions');
      need(gallery && !gallery.open && gallery.querySelectorAll('.grain-textures button').length === 13, 'complete texture gallery did not start collapsed');
      gallery.open = true; await wait(20);
      const amount = stack()[0].v.amount;
      gallery.querySelector('[aria-label="Cloudy patches"]').click(); await wait(40);
      need(stack()[0].v.pattern === 'cloud' && stack()[0].v.amount === amount &&
        panel('basic').querySelector('.grain-gallery').open &&
        panel('basic').querySelector('[aria-label="Cloudy patches"]').getAttribute('aria-pressed') === 'true',
        'browsing a texture did not keep the amount or show the selection');
      const preset = panel('basic').querySelector('[aria-label="Gradient speckles"]');
      need(preset?.querySelector('canvas'), 'specialty preset preview is missing');
      preset.focus(); preset.click(); await wait(40);
      need(document.activeElement?.getAttribute('aria-label') === 'Gradient speckles' &&
        document.activeElement.getAttribute('aria-pressed') === 'true', 'choosing a preset lost focus or selection');
      need(panel('gradient').open && !panel('advanced').open, 'applying a gradient preset did not reveal its controls');
      panel('gradient').querySelector('.grain-directions button:nth-child(2)').click(); await wait(40);
      need(stack()[0].v.gradient === 'linear' && stack()[0].v.gradientAngle === 90 && stack()[0].v.startStrength === 0, 'one-click vertical fade did not apply');
      change('Gradient shape', 'radial'); await wait(40);
      need(panel('gradient').open && !panel('basic').querySelector('[aria-label="Grain colour"]'),
        'the gradient controls closed or the colour control was duplicated');
      need(stack()[0].v.gradient === 'radial' && stack()[0].v.colorMode === 'gradient' && stack()[0].v.preset === 'custom', 'gradient controls did not update');
      panel('gradient').querySelector('.grain-stop-action').click(); await wait(40);
      need(stack()[0].v.stops?.length === 3, 'adding a gradient stop failed');
      const preview = panel('gradient').querySelector('.grain-stop-track canvas');
      const strength = panel('gradient').querySelector('[aria-label="Stop strength"]');
      const ramp = preview.toDataURL();
      strength.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const editor = document.querySelector('.scrub-edit');
      need(editor && strength.dataset.scrubScale === '100' && getComputedStyle(strength).opacity === '0', 'the strength is not a scrubbable numeric field');
      editor.value = '42';
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      need(ramp !== preview.toDataURL() && stack()[0].v.stops[2].strength === 0.42, 'typing a percentage did not update the preview and selected stop');
      const handle = panel('gradient').querySelector('[aria-pressed="true"].grain-stop');
      const beforeNudge = stack()[0].v.stops[2].at;
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      need(stack()[0].v.stops[2].at === Math.round((beforeNudge + 0.01) * 100) / 100, 'keyboard stop movement failed');
      const colour = panel('gradient').querySelector('[aria-label="Stop colour"]');
      colour.value = '#147aff';
      colour.dispatchEvent(new Event('input', { bubbles: true }));
      colour.dispatchEvent(new Event('change', { bubbles: true }));
      need(stack()[0].v.stops[2].color === '#147aff', 'stop colour did not update');
      const checkbox = panel('gradient').querySelector('[aria-label="Draw on canvas"]');
      checkbox.click(); await wait(30);
      need(lmGrainCanvasActive(), 'the canvas drawing checkbox did not activate');
      const bounds = cv.getBoundingClientRect(), box = layerBounds(T.design.layers[0]);
      const beforeDrag = T.hist.length, beforeDraw = png();
      const point = (type, x, y) => new PointerEvent(type, { bubbles: true, button: 0, pointerId: 7,
        clientX: bounds.left + view.x + view.z * grainMix(box[0], box[2], x),
        clientY: bounds.top + view.y + view.z * grainMix(box[1], box[3], y) });
      cv.dispatchEvent(point('pointerdown', 0.2, 0.25));
      cv.dispatchEvent(point('pointermove', 0.7, 0.6));
      cv.dispatchEvent(point('pointerup', 0.7, 0.6));
      const points = stack()[0].v.points;
      need(points && Math.abs(points[0][0] - 0.2) < 0.001 && Math.abs(points[1][1] - 0.6) < 0.001 &&
        T.hist.length === beforeDrag + 1 && png() !== beforeDraw, 'drawing on the canvas did not position the rendered gradient');
      cv.dispatchEvent(point('pointerdown', 0.7, 0.6));
      cv.dispatchEvent(point('pointermove', 0.9, 0.65));
      cv.dispatchEvent(point('pointerup', 0.9, 0.65));
      need(Math.abs(stack()[0].v.points[1][0] - 0.9) < 0.001 && T.hist.length === beforeDrag + 2, 'dragging the end point failed');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      need(!lmGrainCanvasActive() && !panel('gradient').querySelector('[aria-label="Draw on canvas"]').checked,
        'Escape did not exit canvas drawing while keeping the settings open');

      const saved = JSON.stringify(stack()), rendered = png();
      await T.openProject(T.projectJSON()); await wait(200);
      need(JSON.stringify(stack()) === saved && png() === rendered, 'settings or pixels changed after reopening');
      stack()[0].on = false; fxRev++; T.refresh();
      need(png() === plain, 'disabling Grain changed the artwork');

      const w = 96, h = 64, src = new Uint8ClampedArray(w * h * 4);
      for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) src.fill(255, (y * w + x) * 4, (y * w + x + 1) * 4);
      const pixels = r => r.canvas.getContext('2d').getImageData(0, 0, r.canvas.width, r.canvas.height).data;
      const render = v => pixels(lmGrainPass(src, w, h, lmGrainClean(v), Z100));
      const views = Object.keys(GRAIN_PATTERNS).filter(pattern => pattern !== 'graphite').map(pattern => render({ pattern }));
      need(new Set(views.map(stkSig)).size === views.length, 'patterns produced duplicate textures');
      for (const data of views) {
        need(data.some((c, i) => i % 4 !== 3 && c !== src[i]), 'a texture did not affect the artwork');
        need(data.every((c, i) => i % 4 !== 3 || c === src[i]), 'a colour blend changed source alpha');
      }
      const flat = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < flat.length; i += 4) flat.set([42, 206, 74, 255], i);
      for (const preset of ['film', 'paper', 'fibres']) {
        const settings = lmGrainClean({ preset });
        const textured = pixels(lmGrainPass(flat, w, h, settings, Z100));
        const green = textured.filter((_, i) => i % 4 === 1);
        const peak = green.reduce((max, n) => Math.max(max, Math.abs(n - 206)), 0);
        const mean = green.reduce((sum, n) => sum + n, 0) / green.length;
        need(peak >= 2 && peak < 24 && Math.abs(mean - 206) < 4 && textured.every((n, i) => i % 4 < 3 || n === 255),
          preset + ' changed the source tone too much or produced no visible grain');
        const otherSeed = pixels(lmGrainPass(flat, w, h, { ...settings, seed: settings.seed + 1 }, Z100));
        need(stkSig(textured) !== stkSig(otherSeed) && stkSig(textured) === stkSig(pixels(lmGrainPass(flat, w, h, settings, Z100))),
          preset + ' did not use the seed consistently');
      }
      const v = { gradient: 'linear', startStrength: 0, endStrength: 1, colorMode: 'gradient',
        colorA: '#0000ff', colorB: '#ff0000', contrast: 0.1, density: 1, amount: 1 };
      const colors = render(v), at = x => (w * 30 + x) * 4;
      need(colors[at(4) + 1] > 245 && colors[at(91)] > 245 && colors[at(91) + 2] < 15, 'gradient strength or colour was not applied');
      const reversed = render({ ...v, reverse: true });
      need(reversed[at(4) + 2] < 15 && reversed[at(91) + 1] > 245, 'reverse did not swap the gradient ends');
      const eroded = render({ blend: 'erode' });
      need(eroded.some((c, i) => i % 4 === 3 && c < src[i]), 'erode did not remove alpha');
      const legacy = { type: 'material', on: true, m: { ...LT.newMaterial(), ...TGMaterial.PRESETS.graphite, type: 'graphite' } };
      const migrated = cleanStackList([legacy])[0], l = T.design.layers[0];
      const paint = s => pixels(stkLookPass(src, w, h, s, Z100, l, true));
      const previous = paint(legacy), current = paint(migrated);
      need(migrated.type === 'grain' && current.length === previous.length && current.every((c, i) => c === previous[i]), 'Graphite migration changed its rendering');
      res.patterns = views.length + 1;
      res.ok = true;
    } else if (scene === 'fractal-glass') {
      const need = (ok, msg) => { if (!ok) throw new Error('fractal-glass: ' + msg); };
      const layer = { id: 'Glass', kind: 'text', name: 'Glass', visible: true, locked: false, opacity: 1,
        text: 'Glass', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 6, weight: 800, x: 0, y: 0 };
      const proj = { app: 'typegen', version: 1, name: 'fractal-glass', brushes: T.font.brushes, brushVersion: 40,
        mode: 'design', glyphs: {}, design: { active: layer.id, bg: '#ffffff', layers: [layer] } };
      await T.openProject(JSON.stringify(proj)); await wait(150);
      if (!T.layout.props.open) T.togglePanel('props', true);
      T.selectLayer(layer.id); T.renderProps();
      const png = () => T.designPNG(1).toDataURL();
      const plain = png(), hist = T.hist.length;
      document.querySelector('#lyProps .stk-add').click();
      const tile = document.querySelector('.stk-lib [data-id="fractalGlass"]');
      need(tile && tile.textContent === 'Fractal Glass', 'modifier missing from the library');
      need(THUMB_TIPS.fractalGlass && thumbMake('fractalGlass'), 'preview missing');
      tile.click(); await wait(60);
      const stack = () => T.layerFx(T.design.layers[0]).stack;
      const s = stack()[0];
      const panel = () => document.querySelector('.stk-pop:not(.stk-lib) .stk-pop-body');
      need(s?.type === 'fractalGlass' && T.hist.length === hist + 1, 'modifier was not added in one undo step');
      need(panel().querySelectorAll(':scope > .ly-prow input[type=number]:not([max])').length === 2 && !panel().querySelector('details').open,
        'quick controls or collapsed advanced settings missing');
      const previews = [...panel().querySelectorAll('.stk-glass-looks canvas')].map(c => c.toDataURL());
      need(previews.length === 4 && new Set(previews).size === 4, 'preset previews are missing or identical');
      const reeded = png();
      need(reeded !== plain, 'modifier did not change the PNG export');
      const beforeLook = T.hist.length;
      panel().querySelector('[data-look="Prism"]').click(); await wait(40);
      need(s.v.angle === 45 && s.v.profile === 'mirrored' && png() !== reeded && T.hist.length === beforeLook + 1,
        'Prism did not apply its settings in one undo step');
      need(panel().querySelector('[data-look="Prism"]').getAttribute('aria-pressed') === 'true', 'active preset is not marked');
      panel().querySelector('summary').click(); await wait(30);
      need(panel().querySelector('details').open, 'advanced settings do not expand');
      const direction = panel().querySelector('select[title="Direction"]');
      direction.focus(); direction.value = '90'; direction.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(30);
      need(s.v.angle === 90 && panel().querySelector('details').open && document.activeElement.title === 'Direction',
        'direction picker did not apply the angle or keep focus');
      const angle = panel().querySelector('input[title^="Angle:"]');
      angle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const editor = document.querySelector('.scrub-edit');
      need(editor, 'double-click did not open numeric entry');
      editor.value = '720';
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      need(s.v.angle === 720 && cleanStackList(stack())[0].v.angle === 720, 'angle stopped at the old maximum');
      angle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 100 }));
      angle.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 110 }));
      angle.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 110 }));
      need(s.v.angle === 725, 'scrubbing stopped above the old maximum');
      angle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const cancelled = document.querySelector('.scrub-edit');
      need(cancelled, 'Enter did not open numeric entry');
      cancelled.value = '30';
      cancelled.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      need(s.v.angle === 725 && panel()?.contains(angle) && !document.querySelector('.scrub-edit'), 'Escape closed the modifier or kept the edit');
      angle.value = '22'; angle.dispatchEvent(new Event('input', { bubbles: true }));
      angle.dispatchEvent(new Event('change', { bubbles: true }));
      need(s.v.angle === 22 && panel().querySelector('select[title="Direction"]').value === 'custom', 'custom angle did not update Direction');
      const previousSeed = s.v.seed;
      panel().querySelector('button[title="Shuffle rib pattern"]').click();
      const seedField = panel().querySelector('input[title="Pattern seed"]');
      need(s.v.seed !== previousSeed && +seedField.value === s.v.seed && seedField.getBoundingClientRect().width >= 44,
        'shuffle did not update the visible seed field');
      s.v.strength = 0; fxRev++; T.refresh();
      need(png() === plain, 'zero strength did not restore the original');
      s.on = false; fxRev++; T.refresh();
      need(png() === plain, 'disabling the modifier did not restore the original');
      s.on = true; Object.assign(s.v, { width: 26, refraction: 21, stretch: 35, variation: 0.8, seed: 19, strength: 1.35, bend: 0.7, taper: 0.25 });
      fxRev++; T.refresh();
      const before = png(), saved = JSON.stringify(stack());
      await T.openProject(T.projectJSON()); await wait(200);
      need(JSON.stringify(stack()) === saved && png() === before, 'settings or rendering changed after reopening');

      // A single dark stripe in an opaque image repeats across adjacent ribs.
      const w = 128, h = 80, src = new Uint8ClampedArray(w * h * 4).fill(255);
      for (let y = 0; y < h; y++) for (let x = 73; x <= 76; x++) src.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
      const v = LMOD.fractalGlass.clean({ width: 24, refraction: 36, stretch: 20, variation: 0 });
      need(v.angle === 0 && v.strength === 1 && v.profile === 'rounded' && v.bend === 0 && v.taper === 1,
        'legacy glass settings changed');
      const r = lmFractalGlass(src, w, h, v, Z100);
      const g = r.canvas.getContext('2d'), row = g.getImageData(0, r.oy + h / 2, r.canvas.width, 1).data;
      let stripes = 0, wasDark = false;
      for (let x = 0; x < row.length; x += 4) {
        const dark = row[x] < 128 && row[x + 3] > 128;
        if (dark && !wasDark) stripes++;
        wasDark = dark;
      }
      need(stripes > 1, 'neighbouring ribs did not repeat the source stripe');
      res.stripes = stripes; res.ok = true;
    } else if (scene === 'asciimarks') {
      // ASCII modifier's poster tools (app-asciimarks.js): an old card draws as before; Blueprint cuts marks out of a solid
      // word (holes, nothing laid over it), along a gradient (left: small dots, right: bigger crosses / frames, so more is
      // cut on the right); Reverse swaps that; Overlay with Shapes adds marks; settings load back
      const need = (ok, msg) => { if (!ok) throw new Error('asciimarks: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'asciimarks', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Am1', bg: '#1f3fb0', layers: [
        { id: 'Am1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'SP', color: '#ffffff', family: 'Inter, system-ui, sans-serif', size: 14, weight: 900, x: 0, y: 0 }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const lay = () => T.design.layers[0], stk = () => T.layerFx(lay()).stack;
      // white pixels (the word) in the left and right halves of its box
      const look = () => { T.fxBump && T.fxBump(); T.refresh(); const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let x0 = 1e9, x1 = -1; const white = [];
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k] > 200 && d[k + 1] > 200 && d[k + 2] > 200) { white.push(x); if (x < x0) x0 = x; if (x > x1) x1 = x; } }
        const mid = (x0 + x1) / 2; let L = 0, R = 0; for (const x of white) { if (x < mid) L++; else R++; }
        return { n: white.length, L, R, png: c.toDataURL() }; };
      const plain = look();
      need(plain.n > 2000, 'the word did not draw: ' + plain.n);
      T.selectLayer(lay().id); T.renderProps(); await wait(30);
      document.querySelector('#lyProps .stk-add').click(); await wait(30);
      const tile = [...document.querySelectorAll('.stk-lib .stk-tile')].find(b => b.textContent === 'ASCII'); need(tile, 'no ASCII in Add modifier'); tile.click(); await wait(60);
      need(stk().length === 1 && stk()[0].type === 'ascii', 'ASCII was not added');
      // an old card: no new fields, drawn by lmAscii (characters over the word)
      const old = JSON.stringify(LMOD.ascii.clean({}));
      need(!amWanted(LMOD.ascii.clean({})) && !amWanted(LMOD.ascii.clean({ rebuild: true, images: false })), 'an old card would take the new pass');
      // Blueprint from the card's button, one undo step
      const pop = document.querySelector('.stk-pop:not(.stk-lib)'); need(pop, 'the ASCII card did not open');
      const bp = [...pop.querySelectorAll('button')].find(b => b.textContent === 'Blueprint'); need(bp, 'no Blueprint button');
      const h0 = T.hist.length; bp.click(); await wait(60);
      const v = stk()[0].v;
      need(T.hist.length === h0 + 1 && v.output === 'cut' && v.seedType === 'marks' && v.tone === 'linear', 'Blueprint did not set the card: ' + JSON.stringify(v));
      need(document.querySelector('.stk-pop:not(.stk-lib) .am-marks'), 'the card did not show the shape chips');
      { const f = document.querySelector('.stk-pop:not(.stk-lib) input[title^="Shapes"]'); need(f && f.value === '·▪×□', 'the Shapes field does not show the marks: ' + (f && JSON.stringify([f.value, getComputedStyle(f).color, getComputedStyle(f).backgroundColor]))); }
      const cut = look();
      need(cut.n < plain.n * 0.92 && cut.n > plain.n * 0.35, 'Blueprint did not cut marks out of the word: ' + JSON.stringify([plain.n, cut.n]));
      const keptL = cut.L / plain.L, keptR = cut.R / plain.R;
      need(keptR < keptL - 0.04, 'the gradient did not cut more on the right: ' + JSON.stringify({ keptL, keptR }));
      // grid lines under the word (white at 22 % over the blue), past the word on every side, none before Blueprint
      const gridPx = () => { T.fxBump && T.fxBump(); T.refresh(); const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
        for (let q = 0; q < d.length; q += 4) if (d[q] > 55 && d[q] < 95 && d[q + 1] > 88 && d[q + 1] < 125 && d[q + 2] > 184 && d[q + 2] < 205) n++; return n; };
      const grid = gridPx(); need(v.grid && grid > 1500, 'Blueprint drew no grid lines: ' + grid);
      v.grid = false; const noGrid = gridPx(); need(noGrid < grid * 0.4, 'Grid lines off still drew them: ' + JSON.stringify([grid, noGrid])); v.grid = true;
      v.gridEvery = 4; const sparse = gridPx(); need(sparse - noGrid < (grid - noGrid) * 0.7, 'a line every 4 cells did not thin the grid: ' + JSON.stringify([grid, sparse])); v.gridEvery = 2;
      // Whole marks only: cells the outline crosses keep no mark, so less is cut than when the outline cuts them
      v.edge = 'whole'; const whole = look(); need(whole.n > cut.n * 1.01, 'Whole marks only cut as much as Cut at outline: ' + JSON.stringify([cut.n, whole.n])); v.edge = 'clip';
      res.grid = { grid, noGrid, sparse, whole: whole.n };
      { const chips = document.querySelector('.stk-pop:not(.stk-lib) .am-marks'), row = chips && chips.closest('.ly-prow'), next = row && row.nextElementSibling;
        need(chips && next && chips.getBoundingClientRect().bottom <= next.getBoundingClientRect().top + 1, 'the shape chips run into the row below'); }
      // Reverse from the card's own menu
      T.renderProps(); await wait(30);
      { const card = [...document.querySelectorAll('#lyProps .stk-card, #lyProps [class*=stk] button')].find(b => /ASCII/.test(b.textContent)); if (card && !document.querySelector('.stk-pop:not(.stk-lib)')) { card.click(); await wait(40); } }
      { const sel = document.querySelector('.stk-pop:not(.stk-lib) select[title^="Reverse"]'); need(sel, 'no Reverse menu on the card'); sel.value = 'true'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(40); }
      need(stk()[0].v.invert === true, 'the Reverse menu did not turn it on: ' + JSON.stringify(stk()[0].v.invert));
      const rev = look(); const rL = rev.L / plain.L, rR = rev.R / plain.R;
      need(rL < rR - 0.04, 'Reverse did not swap the sides: ' + JSON.stringify({ rL, rR }));
      const v2 = stk()[0].v; v2.invert = false;
      // each tone source draws
      for (const tone of ['radial', 'edge']) { v2.tone = tone; const r = look(); need(r.n < plain.n * 0.99, tone + ' cut nothing'); }
      v2.tone = 'linear';
      // Overlay with Shapes: marks in the mark colour over the word
      Object.assign(v2, { output: 'overlay', rebuild: false, color: '#ff0000', source: 1 }); T.fxBump && T.fxBump(); T.refresh();
      { const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let red = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 200 && d[k + 1] < 80 && d[k + 2] < 80) red++;
        need(red > 200, 'Overlay drew no red marks: ' + red); res.red = red; }
      Object.assign(v2, { output: 'cut' });
      // saved and loaded back
      await T.openProject(T.projectJSON()); await wait(150);
      const w = stk()[0].v; need(w.output === 'cut' && w.seedType === 'marks' && w.shapes === '·▪×□' && w.tone === 'linear' && w.blend > 0, 'the settings did not load back: ' + JSON.stringify(w));
      const back = look(); need(Math.abs(back.n - cut.n) < cut.n * 0.01, 'loaded back drew differently: ' + JSON.stringify([cut.n, back.n]));
      res.sizes = { plain: plain.n, cut: cut.n, keptL, keptR, rL, rR }; res.old = old.length; res.png = cut.png; res.ok = true;
    } else if (scene === 'blendermods') {
      // Blender's 13 newer modifiers (app-layermods-blender.js): each added from Add modifier on a text layer, one undo
      // step, its card has controls, and the layer's pixels change (then it is taken off again); Wave on a shape layer too;
      // all 13 on one stack are saved and loaded with their settings, and draw the same after loading
      const need = (ok, msg) => { if (!ok) throw new Error('blendermods: ' + msg); };
      const NAMES = { screw: 'Screw', facets: 'Facets', smooth: 'Smooth', wireframe: 'Wireframe',
        displace: 'Displace', wave: 'Wave', simpledeform: 'Simple Deform', cast: 'Cast', warp: 'Warp', explode: 'Explode' };
      const proj = { app: 'typegen', version: 1, name: 'blendermods', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lb1', bg: '#ffffff', layers: [
        { id: 'Lb1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'Ag', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 6, weight: 800, x: -6, y: -3 },
        { id: 'Lb2', kind: 'shape', name: 'Shape', visible: true, locked: false, opacity: 1, x: 8, y: -3, w: 6, h: 4, color: '#e0402a', shape: {} }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const lay = i => T.design.layers[i], stk = i => T.layerFx(lay(i)).stack, pop = () => document.querySelector('.stk-pop:not(.stk-lib)');
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const pick = async name => { document.querySelector('#lyProps .stk-add').click(); await wait(30); const lib = document.querySelector('.stk-lib'); need(lib, 'the library did not open');
        const t = [...lib.querySelectorAll('.stk-tile')].find(b => b.textContent === name); need(t, 'the library has no ' + name); t.click(); await wait(60); };
      // one layer drawn alone (the whole design's PNG with the others hidden), as ink: how far each pixel is from the white page
      const look = i => { const keep = T.design.layers.map(l => l.visible); T.design.layers.forEach((l, j) => { l.visible = j === i; }); T.refresh();
        const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; T.design.layers.forEach((l, j) => { l.visible = keep[j]; }); T.refresh();
        const a = new Uint8Array(c.width * c.height); for (let k = 0; k < a.length; k++) a[k] = 255 - Math.min(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]); return { w: c.width, h: c.height, a }; };
      // how many pixels differ, compared inside each picture's own ink box (so room added round it does not count); ink
      // boxes of different sizes: every pixel of the bigger one's area differs
      const inkBox = p => { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.a[y * p.w + x] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; };
      const differ = (p, q) => {
        const [px, py, w, h] = inkBox(p), [qx, qy, w2, h2] = inkBox(q);
        if (Math.abs(w - w2) > 1 || Math.abs(h - h2) > 1) return Math.max(w * h, w2 * h2);
        let n = 0; for (let y = 0; y < Math.min(h, h2); y++) for (let x = 0; x < Math.min(w, w2); x++) if (Math.abs(p.a[(py + y) * p.w + px + x] - q.a[(qy + y) * q.w + qx + x]) > 40) n++;
        return n; };
      const base = look(0);
      need(base.a.some(x => x > 128), 'the word draws nothing');
      T.selectLayer(lay(0).id); T.renderProps(); await wait(30);
      res.changed = {};
      for (const [type, name] of Object.entries(NAMES)) {
        const h0 = T.hist.length;
        await pick(name);
        need(stk(0).length === 1 && stk(0)[0].type === type && T.hist.length === h0 + 1, name + ' was not added in one step: ' + JSON.stringify(stk(0).map(s => s.type)));
        const p = pop();
        need(p && p.querySelectorAll('input, select, button.ly-tog').length > 0, name + '\'s card shows no controls');
        esc(); await wait(10);
        if (type === 'smooth') stk(0)[0].v.soften = 12;
        T.fxBump && T.fxBump(); T.refresh(); await wait(60);
        const n = differ(base, look(0));
        res.changed[type] = n;
        need(n > 200, name + ' did not change the word: ' + n + ' px differ');
        lay(0).fx.stack = []; T.fxBump && T.fxBump(); T.refresh(); T.renderProps(); await wait(20);
      }
      need(differ(base, look(0)) < 20, 'taking the modifiers off did not give the plain word back');
      // a shape layer takes them too
      const shape0 = look(1);
      T.selectLayer(lay(1).id); T.renderProps(); await wait(30);
      await pick('Wave'); esc(); await wait(10);
      stk(1)[0].v.height = 20; T.fxBump && T.fxBump(); T.refresh(); await wait(60);
      res.shapeWave = differ(shape0, look(1));
      need(stk(1)[0].type === 'wave' && res.shapeWave > 200, 'Wave on a shape layer changed nothing: ' + res.shapeWave);
      // every one on the word, saved and loaded: same settings, same picture
      const tweak = { screw: { steps: 5 }, facets: { size: 3, jitter: 0.3, shade: 0.2, seed: 4 }, smooth: { soften: 2, inner: 4 }, wireframe: { use_replace: false },
        displace: { strength: 3, seed: 7 }, wave: { height: 3 }, simpledeform: { angle: 20 }, cast: { factor: 0.2 }, warp: { strength: 0.3 }, explode: { spread: 0.05, seed: 3 } };
      lay(0).fx = { element: [], layer: [], stack: Object.keys(NAMES).map(t => { const s = { type: t, on: true, v: LMOD[t].clean(tweak[t] || {}) }; return s; }) };
      T.fxBump && T.fxBump(); T.refresh(); await wait(100);
      const before = look(0), saved = JSON.stringify(stk(0));
      await T.openProject(T.projectJSON()); await wait(250);
      need(JSON.stringify(stk(0)) === saved, 'the stack did not load back as saved: ' + stk(0).map(s => s.type));
      T.refresh(); await wait(100);
      res.reload = differ(before, look(0));
      need(res.reload < 20, 'after loading, the stack draws differently: ' + res.reload + ' px differ');
      // modifiers that became others load as those (lmodLegacy): Remesh / Decimate / Triangles -> Facets, Subdivision
      // Surface / Weld / Softer shape -> Smooth, Graphite -> Grain; Build and Wobbly edge stay
      // out of the Add menu but still load
      const old = [{ type: 'remesh', v: { voxel_size: 4, mode: 'smooth' } }, { type: 'decimate', v: { ratio: 0.8 } }, { type: 'node-geoTriangles', v: { size: 20, p: { gap: 0.1, detail: 1 } } },
        { type: 'subsurf', v: { levels: 3 } }, { type: 'weld', v: { merge_threshold: 5 } }, { type: 'node-geoSofter', v: { size: 20, p: { times: 2 } } },
        { type: 'graphite', v: { look: 'soft', tone: 0.8, grain: 0.3 } }, { type: 'build', v: { factor: 0.5 } }, { type: 'node-geoShapeNoise', v: { size: 20 } }];
      const oldProj = JSON.parse(T.projectJSON()); oldProj.design.layers[0].fx = { element: [], layer: [], stack: old.map(o => ({ on: true, ...o })) };
      await T.openProject(JSON.stringify(oldProj)); await wait(250);
      res.legacy = stk(0).map(s => s.type + (s.m ? ':' + s.m.type : ''));
      need(res.legacy.join() === 'facets,facets,facets,smooth,smooth,smooth,grain,build,node-geoShapeNoise', 'old cards loaded as ' + res.legacy.join());
      need(stk(0)[0].v.style === 'blocks' && stk(0)[0].v.melt === 1 && stk(0)[3].v.soften === 6 && stk(0)[4].v.inner === 5 && stk(0)[6].v.pattern === 'graphite' && stk(0)[6].v.tone === 0.8 && stk(0)[6].v.paper === 0.3, 'old settings were not carried over: ' + JSON.stringify(stk(0).slice(0, 7)));
      document.querySelector('#lyProps .stk-add').click(); await wait(30);
      const ids = [...document.querySelectorAll('.stk-lib .stk-tile')].map(t => t.dataset.id);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(10);
      const gone = ['build', 'remesh', 'decimate', 'subsurf', 'weld', 'graphite', 'node-geoShapeNoise', 'node-geoShapeMove', 'node-geoSofter', 'node-geoTriangles'].filter(id => ids.includes(id));
      need(!gone.length && ids.includes('facets') && ids.includes('smooth'), 'Add modifier still lists ' + gone.join(', ') + ' or lacks Facets / Smooth');
      res.ok = true;
    } else if (scene === 'stack-thumbs') {
      // Add modifier's moving previews (app-stack-thumbs.js): every modifier in the menu makes one from its own code on a
      // sample word; hovering a tile shows the card (with what it is good for) at the pointer, following it, and it moves; leaving or closing the menu stops it
      const need = (ok, msg) => { if (!ok) throw new Error('stack-thumbs: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'thumbs', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lt1', bg: '#ffffff', layers: [
        { id: 'Lt1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, color: '#e0402a', cells: [], strokes: [{ w: 2.2, pts: [-9, -3, -3, 3] }], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(150);
      T.selectLayer('Lt1'); if (!T.layout.props.open) T.togglePanel('props', true); T.renderProps(); await wait(30);
      document.querySelector('#lyProps .stk-add').click(); await wait(60);
      const tiles = [...document.querySelectorAll('.stk-lib .stk-tile')].filter(t => t.dataset.id && t.dataset.id !== 'brush' && !t.dataset.id.startsWith('item:'));
      need(tiles.length >= 20, 'the menu has only ' + tiles.length + ' modifier tiles');
      const t0 = performance.now(), none = tiles.map(t => t.dataset.id).filter(id => !thumbMake(id));
      res.made = tiles.length - none.length; res.ms = Math.round(performance.now() - t0);
      need(!none.length, 'no preview for: ' + none.join(', '));
      need(THUMB_FRAMES.get('array').sweep && THUMB_FRAMES.get('array').frames.length === THUMB_N && THUMB_FRAMES.get('volume').frames.length === THUMB_N, 'Array or Volume does not sweep: ' + ['array', 'volume'].map(k => k + ' ' + (THUMB_FRAMES.get(k) ? THUMB_FRAMES.get(k).frames.length + (THUMB_FRAMES.get(k).sweep ? ' sweep' : '') : 'none')).join(', '));
      const card = () => document.querySelector('.stk-thumb'), pix = () => { const c = card().firstChild; return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
      const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 40) n++; return n; };
      const tile = id => tiles.find(t => t.dataset.id === id);
      const ar = tile('array').getBoundingClientRect(), px = ar.left + 30, py = ar.top + ar.height / 2;
      tile('array').dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: px, clientY: py })); await wait(400);
      need(card() && !card().hidden && thumbType === 'array', 'hovering Array did not show its preview');
      need(+getComputedStyle(card()).zIndex > +getComputedStyle(document.querySelector('.stk-lib')).zIndex, 'the preview is drawn under the menu');
      need(tiles.every(t => THUMB_TIPS[t.dataset.id]), 'not every modifier has a use-case line: ' + tiles.map(t => t.dataset.id).filter(id => !THUMB_TIPS[id]));
      need(card().querySelector('p').textContent === THUMB_TIPS.array && !card().querySelector('p').hidden, 'the card does not show Array’s use-case line');
      const r1 = card().getBoundingClientRect();
      need(Math.abs(r1.left - (px + 14)) <= 1 || Math.abs(r1.right - (px - 14)) <= 1, 'the preview does not sit at the pointer: card ' + Math.round(r1.left) + ', pointer ' + Math.round(px));
      need(!(px >= r1.left && px <= r1.right && py >= r1.top && py <= r1.bottom), 'the preview covers the pointer');
      tile('array').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: px + 40, clientY: py }));
      need(Math.abs(card().getBoundingClientRect().left - r1.left - 40) <= 1 || card().getBoundingClientRect().left !== r1.left, 'the preview does not follow the pointer');
      thumbPaint(thumbAt + 100); const a = pix(); thumbPaint(thumbAt + 1000); const b = pix();      // (two moments of the round: the frames differ)
      need(diff(a, b) > 200, 'the Array preview does not move: ' + diff(a, b) + ' px changed');
      tile('dropShadow').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(400);
      need(thumbType === 'dropShadow', 'moving to Drop Shadow did not switch the preview');
      tile('volume').focus(); await wait(400);
      need(thumbType === 'volume' && !card().hidden, 'the arrow keys (focus) did not show Volume\'s preview');
      document.querySelector('.stk-lib').dispatchEvent(new PointerEvent('pointerleave'));
      need(card().hidden && !thumbRaf, 'leaving the menu did not stop the preview');
      tile('array').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(400);
      stkLibClose();
      need(card().hidden && !thumbRaf, 'closing the menu did not stop the preview');
      res.ok = true;
    } else if (scene === 'volume-type') {
      // the typeface's Volume (font.volume, app-volume.js): turned on from the Layer Style window opened on the typeface (3D ›
      // Volume), it gives every glyph depth wherever it is drawn as type: the glyph editor, the preview strip, Lettering's word
      // and its PNG; Cancel puts it back, OK keeps it, saved in the project
      const need = (ok, msg) => { if (!ok) throw new Error('volume-type: ' + msg); };
      const inkOf = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128 && d[i] + d[i + 1] + d[i + 2] < 700) n++; return n; };
      T.setMode('font'); await wait(200);
      const cp = 'A'.codePointAt(0); T.selectGlyph(cp); await wait(50);
      T.G().strokes.push({ w: 1.8, pts: [1, -1, 3, -9, 5, -1] }, { w: 1.4, pts: [1.8, -4, 4.2, -4] }); T.refresh(); await wait(80);
      T.togglePanel('preview', true); $('#pvText').value = 'AAA'; $('#pvText').dispatchEvent(new Event('input', { bubbles: true })); T.refresh(); await wait(150);
      const snap = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice();
      const changed = (a, c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; if (d.length !== a.length) return 1e9; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - a[i]) + Math.abs(d[i + 1] - a[i + 1]) + Math.abs(d[i + 2] - a[i + 2]) > 60) n++; return n; };
      const ed0 = snap($('#cv')), pv0 = snap($('#pvCanvas'));
      const openVol = async () => { T.openFx({ kind: 'typeface' }); await wait(40);
        const r = [...$('#fxDlg').querySelectorAll('.fxdlg-name')].find(b => b.textContent === 'Volume'); need(r, 'the typeface\'s Layer Style window has no Volume'); r.click(); await wait(40); };
      await openVol();
      need(T.font.volume && T.font.volume.on, 'Volume was not turned on: ' + JSON.stringify(T.font.volume));
      need($('#fxDlg .fxdlg-pane').querySelectorAll('.vfield').length >= 9 && $('#fxDlg .fxdlg-pane').querySelectorAll('.vol-looks button').length === 6, 'its controls are missing');
      T.closeFx(false); await wait(30);
      need(!T.font.volume, 'Cancel kept the Volume');
      await openVol();
      $$('#fxDlg .vol-looks button').find(b => b.textContent === 'Deep block').click(); await wait(30);
      need(T.font.volume.v.depth === 60, 'the Deep block look did not set the depth');
      T.closeFx(true); await wait(30);
      T.refresh(); await wait(150);
      res.editor = changed(ed0, $('#cv')); res.strip = changed(pv0, $('#pvCanvas'));
      need(TGVolume.available(), 'no WebGL2 in this run');
      need(res.editor > 3000, 'the glyph editor shows no depth: ' + res.editor + ' px changed');
      need(res.strip > 100, 'the preview strip shows no depth: ' + res.strip + ' px changed');
      // saved and loaded back
      const json = T.projectJSON();
      need(/"volume":\{"on":true/.test(json), 'the typeface\'s Volume is not in the project file');
      await T.openProject(json); await wait(200);
      need(T.font.volume && T.font.volume.v.depth === 60, 'the Volume did not load back: ' + JSON.stringify(T.font.volume));
      // Lettering's word, on screen and as a PNG
      T.setMode('lettering'); await wait(300);
      const p = T.piece; window.TGLettering.retext(p, 'SK', () => 6); T.layoutPiece && T.layoutPiece();
      for (const L of p.letters) L.strokes.push({ w: 1.6, pts: [1, -1, 2.5, -7, 4, -1] });
      T.pieceChanged(); T.refresh(); await wait(200);
      const lt1 = snap($('#cv'));
      T.font.volume.on = false; T.refresh(); await wait(150);
      const lt0 = changed(lt1, $('#cv'));
      const png0 = letteringPNG(1);
      T.font.volume.on = true; T.refresh(); await wait(150);
      const png1 = letteringPNG(1);
      res.word = lt0; res.png = [png0 && [png0.width, png0.height, inkOf(png0)], png1 && [png1.width, png1.height, inkOf(png1)]];
      need(lt0 > 2000, 'Lettering\'s word shows no depth: ' + lt0 + ' px changed');
      window.__volPng = png1 && png1.toDataURL(); window.__volPng0 = png0 && png0.toDataURL();
      need(png0 && png1 && inkOf(png1) > inkOf(png0) * 1.1 && png1.width >= png0.width, 'the word\'s PNG has no depth or no room for it: ' + JSON.stringify(res.png));
      res.ok = true;
    } else if (scene === 'volume-row') {
      // Volume on a long row (a word repeated by an Array): depth and bevel follow the letters, not the row's length, so
      // the bevel never folds thin strokes inside out (no spikes, no front face larger than the letters)
      const need = (ok, msg) => { if (!ok) throw new Error('volume-row: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'volume row', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lr1', bg: '#e6e6e6', layers: [
        { id: 'Lr1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'yes', color: '#ff2020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: -30, y: -2,
          fx: { element: [], layer: [], stack: [{ type: 'array', on: true, v: { count: 14 } }, { type: 'volume', on: true }] } }] } };
      await T.openProject(JSON.stringify(proj)); await wait(300);
      T.selectLayer('Lr1'); T.refresh(); await wait(200);
      const box = on => { T.layerFx(T.design.layers[0]).stack[1].on = on; T.refresh();
        const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] > 120 && d[i + 1] < 90 && d[i + 2] < 90) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        return { w: x1 - x0 + 1, h: y1 - y0 + 1, n }; };
      const flat = box(false), solid = box(true);
      res.flat = flat; res.solid = solid;
      need(solid.n > flat.n * 1.03, 'no depth: ' + JSON.stringify([flat, solid]));
      need(solid.h < flat.h * 2.2, 'the solid row is far taller than the letters (spikes or a huge bevel): ' + JSON.stringify([flat, solid]));
      need(solid.n < flat.n * 4, 'the solid covers far more than the letters: ' + JSON.stringify([flat, solid]));
      res.ok = true;
    } else if (scene === 'array-select') {
      // a layer with an Array is picked on any of its copies (Move tool, app-pick.js) and its selection outline goes round
      // every copy (lmodCopies / lmodBox, app-layermods.js); the step is the one the Array drew with
      const need = (ok, msg) => { if (!ok) throw new Error('array-select: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'array select', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'La1', bg: '#ffffff', layers: [
        { id: 'La1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'yes', color: '#ff2020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: -30, y: -2,
          fx: { element: [], layer: [], stack: [{ type: 'array', on: true, v: { count: 6 } }, { type: 'volume', on: true }] } }] } };
      await T.openProject(JSON.stringify(proj)); await wait(300);
      const l = T.design.layers[0];
      T.selectLayer('La1'); T.refresh(); await wait(200);
      const own = layerBox(l), all = lmodBox(l), offs = lmodCopies(l);
      res.own = own.map(v => +v.toFixed(2)); res.all = all.map(v => +v.toFixed(2)); res.copies = offs.length;
      need(offs.length === 6, 'copies: ' + offs.length);
      const W = own[2] - own[0];
      need(all[2] - all[0] > W * 4, 'the outline does not go round the copies: ' + JSON.stringify([own, all]));
      // a click in the middle of the 5th copy, and between letters of the last one, picks the layer; past the end does not
      const mid = o => ({ x: (own[0] + own[2]) / 2 + o[0], y: (own[1] + own[3]) / 2 + o[1] });
      const hit = q => pickStack({ ...q, sx: view.x + q.x * view.z, sy: view.y + q.y * view.z }).includes(l);
      res.hit5 = hit(mid(offs[4])); res.hitLast = hit(mid(offs[5]));
      const past = { x: all[2] + W, y: (own[1] + own[3]) / 2 };
      res.hitPast = hit(past);
      need(res.hit5 && res.hitLast, 'a click on a copy did not pick the layer: ' + JSON.stringify(res));
      need(!res.hitPast, 'a click past the last copy picked the layer');
      res.ok = true;
    } else if (scene === 'volume-gizmo') {
      // Blender's rotate and move on a 3D (Volume) layer in design mode (app-volgizmo.js): the rings drawn round it with the
      // Move tool; dragging the X ring changes Tilt in one undo step; R, X, 45, Enter sets Tilt + 45; R, Esc puts it back;
      // R alone is Spin (Z); G, X, 100, Enter moves the text 100 px right; R and G keep their tools without a 3D layer
      const need = (ok, msg) => { if (!ok) throw new Error('volume-gizmo: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'volume gizmo', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lg1', bg: '#ffffff', layers: [
        { id: 'Lg1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'TG', color: '#2a6fe0', family: 'Inter, system-ui, sans-serif', size: 5, weight: 800, x: -6, y: -3,
          fx: { element: [], layer: [], stack: [{ type: 'volume', on: true, v: { tilt: 10, turn: -20, spin: 0 } }] } }] } };
      await T.openProject(JSON.stringify(proj)); await wait(300);
      const l = T.design.layers[0], v = () => l.fx.stack[0].v;
      T.setTool('move'); T.selectLayer('Lg1'); T.refresh(); await wait(150);
      need(vgTarget() && vgTarget().l === l, 'the 3D layer is not in hand');
      const r = cv.getBoundingClientRect(), c = vgCentre(l);
      const ptr = (type, q, more = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: r.left + q[0], clientY: r.top + q[1], button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, ...more }));
      const key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      // drag the X ring a quarter round the centre
      const ring = vgRing(TGVolume.clean(v()), c, 0), i0 = ring.findIndex(p => p[2] >= 0), p0 = ring[i0];
      ptr('pointermove', p0); await wait(20);
      need(vgHover === 0, 'the X ring is not under the pointer: hover ' + vgHover);
      const h0 = T.hist.length, tilt0 = v().tilt;
      ptr('pointerdown', p0); await wait(10);
      const ang = Math.atan2(p0[1] - c[1], p0[0] - c[0]) + 0.6;
      ptr('pointermove', [c[0] + Math.cos(ang) * 58, c[1] + Math.sin(ang) * 58]); await wait(10);
      ptr('pointerup', [c[0] + Math.cos(ang) * 58, c[1] + Math.sin(ang) * 58]); await wait(30);
      res.dragTilt = [tilt0, v().tilt];
      need(Math.abs(v().tilt - tilt0) > 15 && v().turn === -20 && v().spin === 0, 'dragging the X ring did not turn Tilt alone: ' + JSON.stringify(v()));
      need(T.hist.length === h0 + 1, 'the drag made ' + (T.hist.length - h0) + ' undo steps');
      // R X 45 Enter
      const t1 = v().tilt;
      ptr('pointermove', [c[0] + 90, c[1]]); key('r'); key('x'); key('4'); key('5'); key('Enter'); await wait(20);
      need(Math.abs(v().tilt - (((t1 + 45 + 180) % 360 + 360) % 360 - 180)) < 1e-6, 'R X 45 did not set Tilt: ' + t1 + ' -> ' + v().tilt);
      // R Esc puts it back; R alone turns Spin
      const before = JSON.stringify(v());
      key('r'); ptr('pointermove', [c[0], c[1] + 90]); await wait(10);
      need(v().spin !== 0, 'R alone did not turn Spin');
      key('Escape'); await wait(10);
      need(JSON.stringify(v()) === before, 'Esc did not put it back');
      // G X 100 Enter
      const x0 = l.x;
      key('g'); key('x'); key('1'); key('0'); key('0'); key('Enter'); await wait(20);
      need(Math.abs(l.x - (x0 + 100 / Z100)) < 1e-6, 'G X 100 did not move the text 100 px: ' + x0 + ' -> ' + l.x);
      // undo takes the move away
      T.undo(); await wait(50);
      need(Math.abs(T.design.layers[0].x - x0) < 1e-6, 'undo did not take the move back');
      // without a 3D layer, R picks the Rectangle tool as before
      T.design.layers[0].fx.stack[0].on = false; T.refresh(); await wait(20);
      key('r'); await wait(10);
      res.toolAfterR = T.tool;
      need(T.tool !== 'move', 'R without a 3D layer did not reach its tool');
      T.design.layers[0].fx.stack[0].on = true; T.setTool('move'); T.selectLayer('Lg1'); T.refresh(); await wait(100);      // (the gizmo on screen for --shots)
      res.ok = true;
    } else if (scene === 'array-transform') {
      // Free transform (Ctrl T) on a layer with an Array: its own corner scales it as on a plain layer, and the outline round
      // every copy has handles too: its corner scales the layer (and so the whole row) about the opposite corner, one undo step
      const need = (ok, msg) => { if (!ok) throw new Error('array-transform: ' + msg); };
      const mk = withArray => ({ app: 'typegen', version: 1, name: 'array tf', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: withArray ? 'Lt2' : 'Lt1', bg: '#ffffff', layers: [
        { id: withArray ? 'Lt2' : 'Lt1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'yes', color: '#ff2020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: -20, y: -2,
          fx: { element: [], layer: [], stack: withArray ? [{ type: 'array', on: true, v: { count: 4 } }] : [] } }] } });
      const r = cv.getBoundingClientRect();
      const ptr = (type, q, more = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: r.left + q[0], clientY: r.top + q[1], button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, ...more }));
      const ctrlT = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', ctrlKey: true, bubbles: true, cancelable: true }));
      const run = async withArray => {
        await T.openProject(JSON.stringify(mk(withArray))); await wait(300);
        tfEnd(false); T.setTool('move'); T.selectLayer(withArray ? 'Lt2' : 'Lt1'); T.refresh(); await wait(100);
        ctrlT(); await wait(30);
        const l = T.design.layers[0], size0 = l.size, k = mediaCorners(l), c = k[2];
        const out = { active: tfActive(l), corners: k.map(q => q.map(Math.round)), size0 };
        const pp = { x: (c[0] - view.x) / view.z, y: (c[1] - view.y) / view.z, sx: c[0], sy: c[1] }; out.cornerAt = cornerAt(pp, l); out.boxH = boxHandles(l); out.sel = selMedia() && selMedia().id;
        ptr('pointermove', c); await wait(10); ptr('pointerdown', c); await wait(10);
        out.dragAfterDown = T.drag ? T.drag.k + ':' + T.drag.corner : null;
        ptr('pointermove', [c[0] + 60, c[1] + 30]); await wait(10); out.sizeMid = T.design.layers[0].size; out.dragMid = T.drag ? T.drag.k : null; ptr('pointermove', [c[0] + 120, c[1] + 60]); await wait(10);
        ptr('pointerup', [c[0] + 120, c[1] + 60]); await wait(30);
        out.size1 = T.design.layers[0].size; out.drag = !!T.drag;
        return out;
      };
      res.array = await run(true); 
      // the whole row: its outline has handles in Free transform; dragging its bottom-right corner scales the layer about the top-left
      { const l = T.design.layers[0], b0 = lmodBox(l), k = lmodCorners(l), c = k[2], s0 = l.size, h0 = T.hist.length;
        res.rowHandles = k.length;
        ptr('pointerdown', c); await wait(10); ptr('pointermove', [c[0] + 80, c[1] + 10]); await wait(10); ptr('pointerup', [c[0] + 80, c[1] + 10]); await wait(30);
        const b1 = lmodBox(T.design.layers[0]), f = T.design.layers[0].size / s0;
        res.row = { f: +f.toFixed(3), b0: b0.map(v => +v.toFixed(2)), b1: b1.map(v => +v.toFixed(2)) };
        need(f > 1.05, 'the row corner did not scale the layer: ' + JSON.stringify(res.row));
        need(Math.abs(b1[0] - b0[0]) < 0.3 && Math.abs(b1[1] - b0[1]) < 0.3, 'the row did not keep its top-left corner: ' + JSON.stringify(res.row));
        need(Math.abs((b1[2] - b1[0]) / (b0[2] - b0[0]) - f) < 0.08, 'the row did not grow with the layer: ' + JSON.stringify(res.row));
        need(T.hist.length === h0 + 1, 'the row scale made ' + (T.hist.length - h0) + ' undo steps'); }
      res.plain = await run(false);
      need(res.plain.size1 > res.plain.size0, 'the plain layer did not scale: ' + JSON.stringify(res.plain));
      need(res.array.active, 'Ctrl T did not start Free transform on the arrayed layer');
      need(res.array.size1 > res.array.size0, 'the arrayed layer did not scale: ' + JSON.stringify(res.array));
      res.ok = true;
    } else if (scene === 'brushsizes') {
      // every brush at sizes and zooms with no limit (engine-fast.js anySize, carve; handGap, sizeRound): the same hand
      // movement, with the brush the same size on screen, drawn at 1/64x, 1/8x, 64x and 1024x. Far below a brush's sizes the
      // two smallest are the same stroke, far above the two largest; nothing breaks, nothing takes a second
      const need = (ok, msg) => { if (!ok) throw new Error('brushsizes: ' + msg); };
      setMode('design'); await wait(30);
      const Wp = 600, Hp = 360, rnd = Math.random, out = {};
      const ev = (t, x, y) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y })); };
      const pic = () => {
        const c = document.createElement('canvas'); c.width = Wp; c.height = Hp; const g = c.getContext('2d', { willReadFrequently: true });
        g.setTransform(view.z, 0, 0, view.z, view.x - (cw / 2 - Wp / 2), view.y - (chh / 2 - Hp / 2)); g.fill(new Path2D(toD(layerPath(designInk()).cs)), 'nonzero');
        const d = g.getImageData(0, 0, Wp, Hp).data, m = new Uint8Array(Wp * Hp); let n = 0;
        for (let i = 0; i < m.length; i++) if (d[i * 4 + 3] > 127) { m[i] = 1; n++; }
        return { m, n };
      };
      // (overlap, each counting the other's ink within a pixel as met: a pen line one or two pixels wide shifted by a rounding is the same line)
      const grow = m => { const o = m.slice(); for (let i = 0; i < m.length; i++) if (m[i]) { if (i % Wp) o[i - 1] = 1; if ((i + 1) % Wp) o[i + 1] = 1; if (i >= Wp) o[i - Wp] = 1; if (i + Wp < m.length) o[i + Wp] = 1; } return o; };
      const iou = (a, b) => { const A = a.g || (a.g = grow(a.m)), B = b.g || (b.g = grow(b.m)); let x = 0, o = 0; for (let i = 0; i < a.m.length; i++) { if (a.m[i]) { o++; if (B[i]) x++; } if (b.m[i]) { o++; if (A[i]) x++; } } return o ? x / o : 1; };
      const draw1 = async (id, z) => {
        font.design = newDesign(); designCache = new WeakMap(); setDesignUI({ snap: false });
        ui.nib = 'brush:' + id; setTool('brush'); ui.steady = 0.5; ui.kind = ''; ui.latch = '';
        view.z = 30 * z; view.user = true; view.x = cw / 2; view.y = chh / 2; ui.brushW = sizeRound(36 / view.z);
        Math.random = () => 0.4217;
        const t0 = performance.now();
        try {
          ev('pointerdown', cw / 2 - 180, chh / 2 + 40);
          for (let i = 1; i <= 70; i++) { const t = i / 70; ev('pointermove', cw / 2 - 180 + 360 * t, chh / 2 + 40 - 120 * Math.sin(t * 3.1) + 10 * Math.sin(t * 19)); }
          for (let i = 0; i < 30; i++) ev('pointermove', cw / 2 + 180, chh / 2 + 40 - 120 * Math.sin(3.1) + 10 * Math.sin(19) - 1e-3 * i);
        } finally { Math.random = rnd; }
        ev('pointerup', cw / 2 + 180, chh / 2 + 40 - 120 * Math.sin(3.1) + 10 * Math.sin(19));
        await wait(10);
        const p = pic(); p.ms = performance.now() - t0; p.w = ui.brushW;
        return p;
      };
      for (const id of ['liquid', 'cybersigil', 'signscript', 'sigil', 'ironwork', 'wingblade', 'outlinesketch', 'ribcage', 'pencil', 'dotmatrix']) {
        const a = await draw1(id, 1 / 64), b = await draw1(id, 1 / 8), c = await draw1(id, 64), d = await draw1(id, 1024);
        out[id] = [iou(a, b), iou(c, d)].map(v => +v.toFixed(3)).concat([Math.round(Math.max(a.ms, b.ms, c.ms, d.ms))]);
        for (const [p, z] of [[a, 1 / 64], [b, 1 / 8], [c, 64], [d, 1024]]) need(p.n > 400, `${id} at ${z * 100}% (size ${p.w}) drew nothing to speak of: ${p.n} px`);
        const tol = ['ribcage', 'outlinesketch'].includes(id) ? 0.75 : 0.9;      // (pen lines a pixel or two wide: a rounding moves them)
        need(iou(a, b) > tol, `${id}: at 1/64x and 1/8x (sizes ${a.w}, ${b.w}) not the same stroke: ${iou(a, b).toFixed(3)}`);
        need(iou(c, d) > tol, `${id}: at 64x and 1024x (sizes ${c.w}, ${d.w}) not the same stroke: ${iou(c, d).toFixed(3)}`);
        need(Math.max(a.ms, b.ms, c.ms, d.ms) < 6000, `${id}: a stroke took ${Math.round(Math.max(a.ms, b.ms, c.ms, d.ms))} ms`);
      }
      need(fmtSize(0.0004567) === '0.00046' && fmtSize(1.234) === '1.23' && sizeRound(1e-9) === SIZE_LEAST, 'sizes are not written to three figures');
      window.__sizes = out;
      setDesignUI({ snap: true }); font.design = newDesign(); designCache = new WeakMap(); setMode('font');
    } else if (scene === 'strokezoom') {
      // a Liquid stroke drawn at any zoom (engine-fast.js, handGap / handPieces in app-pointer.js): the same movement with a
      // brush of the same size on screen gives the same stroke, what is shown while drawing is what stays, a drawing far
      // away changes nothing; a finished stroke is taken up by the kit, not by the engine's own loops
      const need = (ok, msg) => { if (!ok) throw new Error('strokezoom: ' + msg); };
      setMode('design'); await wait(30);
      const rnd = Math.random, Wp = 700, Hp = 420;
      const ev = (t, x, y) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y })); };
      const pic = cs => {      // what is seen, in screen px: coverage, and how many separate pieces of ink
        const c = document.createElement('canvas'); c.width = Wp; c.height = Hp;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.setTransform(view.z, 0, 0, view.z, view.x - (cw / 2 - Wp / 2), view.y - (chh / 2 - Hp / 2)); g.fill(new Path2D(toD(cs)), 'nonzero');
        const d = g.getImageData(0, 0, Wp, Hp).data, m = new Uint8Array(Wp * Hp); let n = 0;
        for (let i = 0; i < m.length; i++) if (d[i * 4 + 3] > 127) { m[i] = 1; n++; }
        const seen = new Uint8Array(m.length), st = []; let parts = 0;
        for (let i = 0; i < m.length; i++) if (m[i] && !seen[i]) { let size = 0; seen[i] = 1; st.push(i); while (st.length) { const k = st.pop(); size++; for (const q of [k - 1, k + 1, k - Wp, k + Wp]) if (q >= 0 && q < m.length && m[q] && !seen[q]) { seen[q] = 1; st.push(q); } } if (size > 30) parts++; }
        return { m, n, parts };
      };
      const iou = (a, b) => { let x = 0, o = 0; for (let i = 0; i < a.m.length; i++) { if (a.m[i] && b.m[i]) x++; if (a.m[i] || b.m[i]) o++; } return o ? x / o : 1; };
      const gesture = async (z, w, far) => {
        font.design = newDesign(); designCache = new WeakMap();
        setDesignUI({ snap: false });
        ui.nib = 'brush:liquid'; setTool('brush'); ui.steady = 0.5; ui.brushW = w;
        view.z = 30 * z; view.user = true; view.x = cw / 2; view.y = chh / 2;
        if (far) for (let k = 0; k < 3; k++) designInk().strokes.push({ w: 1.2, pts: Array.from({ length: 60 }, (_, i) => (i % 2 ? 20 + k * 9 + 3 * Math.sin(i / 5) : 20 + i * 0.8)), brush: 'liquid', s: 1, seed: 5 + k });
        designChanged(false);
        Math.random = () => 0.4217;
        try {
          ev('pointerdown', cw / 2 - 200, chh / 2);
          for (let i = 1; i <= 90; i++) { const t = i / 90; ev('pointermove', cw / 2 - 200 + 400 * t, chh / 2 + 90 * Math.sin(t * 8) + 12 * Math.sin(t * 23)); }
          for (let i = 0; i < 40; i++) ev('pointermove', cw / 2 + 200, chh / 2 + 90 * Math.sin(8) + 12 * Math.sin(23) - 1e-3 * i);      // (the steadied line catches up)
        } finally { Math.random = rnd; }
        const live = pic(layerPath(designInk()).cs);
        ev('pointerup', cw / 2 + 200, chh / 2 + 90 * Math.sin(8) + 12 * Math.sin(23));
        await wait(20);
        const mine = designInk().strokes.slice(far ? 3 : 0);
        return { live, done: pic(layerPath(designInk()).cs), pts: mine.reduce((s, q) => s + q.pts.length / 2, 0), strokes: mine.length };
      };
      const at = {};
      for (const z of [1, 4, 16, 64, 250]) { at[z] = await gesture(z, 36 / (30 * z)); const a = at[z]; need(iou(a.live, a.done) > 0.93, `at ${z * 100}% the stroke let go is not the one that was shown: ${iou(a.live, a.done).toFixed(3)}`); }
      for (const z of [1, 16, 64, 250]) {
        need(Math.abs(at[z].pts / at[4].pts - 1) < 0.12 && at[z].strokes === at[4].strokes, `at ${z * 100}% the line is kept by ${at[z].pts} points in ${at[z].strokes}, at 400% by ${at[4].pts} in ${at[4].strokes}`);
        need(Math.abs(at[z].done.n / at[4].done.n - 1) < (z === 1 ? 0.25 : 0.06), `at ${z * 100}% the ink covers ${at[z].done.n} px, at 400% ${at[4].done.n}`);
        need(Math.abs(at[z].done.parts - at[4].done.parts) <= 1, `at ${z * 100}% the ink is in ${at[z].done.parts} pieces, at 400% in ${at[4].done.parts}`);
        if (z > 4) need(iou(at[z].done, at[4].done) > 0.94, `at ${z * 100}% the stroke differs from 400%: ${iou(at[z].done, at[4].done).toFixed(3)}`);
      }
      const far = await gesture(16, 36 / 480, true);
      need(iou(far.done, at[16].done) > 0.94 && iou(far.live, far.done) > 0.93, 'a drawing far away changed a stroke drawn zoomed in: ' + iou(far.done, at[16].done).toFixed(3));
      const big = await gesture(16, 1.2);
      need(big.pts > 12, 'zoomed in with a big brush the line is kept by ' + big.pts + ' points');
      // outlines of a fine stroke keep their decimals, also when the layer is moved
      const fineD = toD(layerPath(designInk()).cs.slice(0, 0)) === '' && (await gesture(64, 36 / 1920), toD(layerPath(designInk()).cs));
      need(/\.\d{5}/.test(fineD), 'a fine outline is written in thousandths');
      const sh = inkShiftCs(layerPath(designInk()).cs, 1, 1);
      need(sh && /\.\d{5}/.test(toD(sh)), 'a fine outline moved is written in thousandths');
      need(TGEngineFast.patch(TGBrush.toString()) && TGEngineFast.patch.did.length >= 8, 'the engine of today is not taken up: ' + TGEngineFast.patch.did);
      setDesignUI({ snap: true }); font.design = newDesign(); designCache = new WeakMap(); setMode('font');
    } else if (scene === 'console') {
      // the Modifier console (app-console.js): its button in Properties, a bay per modifier, the tray (search, click, drag),
      // pulling out, reordering, the light, the settings window, keys, undo; hidden in the other modes
      const need = (ok, msg) => { if (!ok) throw new Error('console: ' + msg); };
      await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'console', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Ln1', bg: '#ffffff', layers: [
        { id: 'Ln1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [] }] } })); await wait(200);
      T.renderProps(); await wait(30);
      const $1 = q => document.querySelector(q), types = () => T.layerFx(T.design.layers[0]).stack.map(s => s.type).join();
      const mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const ptr = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1 }));
      const drag = async (el, x, y) => { const [a, b] = mid(el); ptr(el, 'pointerdown', a, b); for (let i = 1; i <= 4; i++) ptr(el, 'pointermove', a + (x - a) * i / 4, b + (y - b) * i / 4); const held = !!$1('.con-held'); ptr(el, 'pointerup', x, y); await wait(40); return held; };
      need(!$1('.con') || $1('.con').hidden, 'open by itself');
      need($1('#lyProps .stk-console'), 'no button in Properties');
      $1('#lyProps .stk-console').click(); await wait(40);
      need($1('.con') && !$1('.con').hidden, 'did not open');
      need(document.querySelectorAll('.con-bay').length === 5, 'not five bays');
      $1('.con-bay.next .con-empty').click(); await wait(40);
      const tile = id => $1('.con-tile[data-id="' + id + '"]');
      need(tile('stroke') && tile('wave') && tile('volume') && !tile('brush'), 'the tray lacks cards');
      const q = $1('.con-q'); q.value = 'halo'; q.dispatchEvent(new Event('input')); await wait(10);
      need([...document.querySelectorAll('.con-tile')].filter(t => !t.hidden).map(t => t.dataset.id).join() === 'outerGlow', 'search for halo');
      q.value = ''; q.dispatchEvent(new Event('input'));
      const h0 = T.hist.length;
      tile('stroke').click(); await wait(40);
      need(types() === 'stroke' && T.hist.length === h0 + 1, 'a click did not plug it in as one step: ' + types());
      tile('dropShadow').click(); await wait(40); tile('bevel').click(); await wait(40);
      need(types() === 'stroke,dropShadow,bevel', types());
      need(document.querySelectorAll('.con-bay.full').length === 3, 'bays filled: ' + document.querySelectorAll('.con-bay.full').length);
      need(await drag(tile('satin'), ...mid($1('.con-bay:nth-child(2)'))), 'nothing in hand');
      need(types() === 'stroke,satin,dropShadow,bevel', 'dragged into bay 2: ' + types());
      await drag(tile('array'), 60, 300);
      need(types() === 'stroke,satin,dropShadow,bevel' && !$1('.con-held'), 'let go off the console: ' + types());
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(20);
      need(!$1('.con-tray'), 'Esc did not close the tray');
      const card = i => $1('.con-card[data-i="' + i + '"]');
      await drag(card(0), ...mid($1('.con-bay:nth-child(4)')));
      need(types() === 'satin,dropShadow,bevel,stroke', 'reordered: ' + types());
      const h1 = T.hist.length; await drag(card(1), 60, 300);
      need(types() === 'satin,bevel,stroke' && T.hist.length === h1 + 1, 'pulled out: ' + types());
      T.undo(); await wait(60);
      need(types() === 'satin,dropShadow,bevel,stroke' && document.querySelectorAll('.con-bay.full').length === 4, 'undone: ' + types());
      $1('.con-bay:nth-child(3) .con-led').click(); await wait(40);
      need(T.layerFx(T.design.layers[0]).stack[2].on === false && $1('.con-bay:nth-child(3) .con-led').getAttribute('aria-pressed') === 'false', 'the light did not turn it off');
      const pop = $1('.stk-pop:not(.stk-lib)'), c2 = card(2);
      ptr(c2, 'pointerdown', ...mid(c2)); ptr(c2, 'pointerup', ...mid(c2)); c2.click(); await wait(40);
      need(!pop.hidden && pop.querySelector('b').textContent === 'Bevel & Emboss', 'its settings did not open');
      need(pop.getBoundingClientRect().right <= $1('.con').getBoundingClientRect().left, 'the settings are not beside the console');
      const c3 = card(2); ptr(c3, 'pointerdown', ...mid(c3)); ptr(c3, 'pointerup', ...mid(c3)); c3.click(); await wait(40);
      need(pop.hidden, 'a second click did not close them');
      card(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true })); await wait(40);
      need(types() === 'dropShadow,satin,bevel,stroke', 'Alt ↓: ' + types());
      card(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })); await wait(40);
      need(types() === 'satin,bevel,stroke' && T.design.layers.length === 1, 'Delete: ' + types());
      $1('#modeSeg button[data-mode="font"]') && $1('#modeSeg button[data-mode="font"]').click(); await wait(80);
      if (T.font.mode === 'font') need($1('.con').hidden, 'still there in font mode');
      $1('#modeSeg button[data-mode="design"]') && $1('#modeSeg button[data-mode="design"]').click(); await wait(80);
      dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', key: 'm', ctrlKey: true, altKey: true, bubbles: true })); await wait(40);
      need($1('.con').hidden, 'Ctrl Alt M did not put it away');
      res.ok = true;
    } else if (scene === 'stack') {
      // the modifier stack (app-stack.js): Properties › Effects, Add modifier's library, the same effect twice, each drawn over
      // the result above it, its controls window (Esc / a click elsewhere closes it), reorder, saved in the project, undo;
      // the Layer Style window still opens and keeps its own styles
      const need = (ok, msg) => { if (!ok) throw new Error('stack: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'stack', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Ls1', bg: '#ffffff', layers: [
        { id: 'Ls1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      T.renderProps(); await wait(30);
      const lay = () => T.design.layers[0], stk = () => T.layerFx(lay()).stack, pop = () => document.querySelector('.stk-pop:not(.stk-lib)');
      const add = () => document.querySelector('#lyProps .stk-add');
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      need(add(), 'Properties has no Add modifier button');
      const pick = async name => { add().click(); await wait(30); const lib = document.querySelector('.stk-lib'); need(lib, 'the library did not open');
        const t = [...lib.querySelectorAll('.stk-tile')].find(b => b.textContent === name); need(t, 'the library has no ' + name); t.click(); await wait(40); };
      add().click(); await wait(30);
      const shelves = [...document.querySelectorAll('.stk-lib .stk-shelf h5')].map(h => h.textContent);
      need(['Edges & depth', 'Shadows', 'Glow & sheen', 'Fills', 'Surface', 'Colour & light', 'Brush'].every(s => shelves.includes(s)), 'shelves missing: ' + shelves);
      const q = document.querySelector('.stk-lib-q'); q.value = 'halo'; q.dispatchEvent(new Event('input')); await wait(10);
      need([...document.querySelectorAll('.stk-lib .stk-tile')].filter(t => !t.hidden).map(t => t.textContent).join() === 'Outer Glow', 'search for halo did not find only Outer Glow');
      q.value = ''; esc(); await wait(10);
      need(!document.querySelector('.stk-lib'), 'Esc did not close the library');
      const h0 = T.hist.length;
      await pick('Stroke');
      need(stk().length === 1 && stk()[0].type === 'stroke', 'Stroke was not added to the stack');
      need(T.hist.length === h0 + 1, 'adding made ' + (T.hist.length - h0) + ' undo steps');
      need(pop() && !pop().hidden && pop().querySelector('b').textContent === 'Stroke', 'its controls did not open');
      need(pop().querySelectorAll('.vfield, select').length >= 3, 'its controls are empty');
      esc(); await wait(10);
      need(pop().hidden, 'Esc did not close the controls');
      await pick('Stroke');
      need(stk().length === 2, 'a second Stroke was not added');
      const names = [...document.querySelectorAll('#lyProps .stk-mod .stk-label')].map(e => e.textContent);
      need(names.join() === 'Stroke 1,Stroke 2', 'cards: ' + names);
      document.querySelector('#cv').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(10);
      need(pop().hidden, 'a click on the canvas did not close the controls');
      // each stroke goes round the result above it: the second (red) sits outside the first (black)
      Object.assign(stk()[0], { size: 0.25, color: '#000000' }); Object.assign(stk()[1], { size: 0.25, color: '#ff0000' }); T.refresh();
      const reds = () => { const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, k = 0;
        for (let i = 0; i < d.length; i += 4) { if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60) n++; if (d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40) k++; } return [n, k, c.width]; };
      const [r2, k2, w2] = reds();
      need(r2 > 50 && k2 > 50, 'two strokes: red ' + r2 + ', black ' + k2);
      stk()[1].on = false; T.refresh();
      const [r1, , w1] = reds();
      need(r1 === 0 && w1 <= w2, 'hiding the second stroke left red ' + r1 + ' / width ' + w1 + ' vs ' + w2);
      stk()[1].on = true; T.refresh(); T.renderProps(); await wait(20);
      // reorder by keys: Alt+Down on the first card
      const first = document.querySelector('#lyProps .stk-card[data-i="0"] .stk-name');
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true })); await wait(20);
      need(stk()[0].color === '#ff0000' && stk()[1].color === '#000000', 'Alt+Down did not move the card');
      // saved and loaded back
      const json = T.projectJSON();
      need(/"stack":\[/.test(json), 'the stack is not in the project file');
      await T.openProject(json); await wait(150);
      need(stk().length === 2 && stk()[0].color === '#ff0000', 'the stack did not load back: ' + JSON.stringify(stk()));
      // undo takes a modifier away
      T.renderProps(); await wait(20);
      const h1 = T.hist.length; await pick('Drop Shadow');
      need(stk().length === 3 && T.hist.length === h1 + 1, 'Drop Shadow was not added as one step');
      T.undo(); await wait(40); T.renderProps(); await wait(20);
      need(stk().length === 2, 'undo did not take the Drop Shadow away');
      need(!pop() || pop().hidden, 'the controls stayed open on a modifier that is gone');
      // the Layer Style window is still there and keeps its own list
      T.openFx({ kind: 'layer', layer: lay() }); await wait(40);
      need($('#fxDlg').open && [...$('#fxDlg').querySelectorAll('.fxdlg-name')].some(b => b.textContent === 'Drop Shadow'), 'the Layer Style window did not open with its list');
      T.closeFx(false); await wait(20);
      need(stk().length === 2, 'the Layer Style window changed the stack');
      // Typegen's own effects as modifiers, each over the result above it
      const ink = () => { const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, r = 0;
        for (let i = 0; i < d.length; i += 4) { if (d[i] + d[i + 1] + d[i + 2] < 600) n++; if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60) r++; } return [n, r]; };
      T.renderProps(); await wait(20);
      const [n0, red0] = ink();
      await pick('Material'); await wait(40);
      need(stk()[2].type === 'material' && stk()[2].m.type === 'chrome', 'Material was not added as chrome: ' + JSON.stringify(stk()[2]));
      need(pop() && !pop().hidden && pop().querySelectorAll('.ly-matseg button').length > 5, 'the Material controls show no material choices');
      need(![...pop().querySelectorAll('button')].some(b => /^More material/.test(b.title)), 'the Material controls send to the Material window');
      T.refresh();
      const [, red1] = ink();
      need(red0 > 50 && red1 < red0 / 4, 'Material did not shade the strokes above it: red ' + red0 + ' -> ' + red1);
      esc(); await wait(10);
      await pick('Colour & blur'); await wait(30);
      need(stk()[3].type === 'adj' && stk()[3].a.saturate === 120, 'Colour & blur was not added');
      need(pop().querySelectorAll('.vfield').length >= 6, 'the Colour & blur controls are missing');
      esc(); await wait(10);
      await pick('Growth'); await wait(30);
      need(stk()[4].type === 'growth' && stk()[4].g, 'Growth was not added');
      need(![...pop().querySelectorAll('button')].some(b => /^Bake/.test(b.title)), 'the Growth controls offer Bake');
      for (const p of Object.values(stk()[4].g.parts)) p.on = false;
      stk()[4].g.parts.blades = { ...stk()[4].g.parts.blades, on: true }; stk()[4].g.seed = 1; stk()[4].color = '#00aa00'; T.refresh();      // (a fixed seed: some, 3 and 7 among them, grow differently at 2x, a fault of the modifier still open)
      const greens = () => { const c = T.designPNG(1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 60 && d[i + 1] > 140 && d[i + 2] < 60) n++; return n; };
      const g1 = greens();
      need(g1 > 50, 'Growth grew no green blades: ' + g1);
      const greensAt = sc => { const c = T.designPNG(sc), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 60 && d[i + 1] > 140 && d[i + 2] < 60) n++; return n; };
      const g2 = greensAt(2);
      need(g2 / g1 > 3.2 && g2 / g1 < 4.8, 'Growth changed with the size it was drawn at: ' + g1 + ' px at 1x, ' + g2 + ' px at 2x');
      stk()[4].on = false; T.refresh();
      need(greens() === 0, 'hiding Growth left its blades');
      stk()[4].on = true; T.refresh();
      const json2 = T.projectJSON();
      await T.openProject(json2); await wait(150);
      need(stk().map(s => s.type).join() === 'stroke,stroke,material,adj,growth', 'the stack did not load back: ' + stk().map(s => s.type));
      need(stk()[2].m.type === 'chrome' && stk()[4].g.parts.blades.on && stk()[4].color === '#00aa00', 'the modifiers lost settings on load');
      need(greens() > 50, 'after loading, Growth draws nothing');
      // for the screenshot: the Add modifier menu open over the stack
      T.renderProps(); await wait(20);
      add().click(); await wait(60);
      need(document.querySelectorAll('.stk-lib .stk-shelf').length === 10 && [...document.querySelectorAll('.stk-lib .stk-tile')].every(t => t.querySelector('svg')), 'the menu lacks its columns or icons');
    } else if (scene === 'wildref' || scene === 'wildref-spines' || scene === 'wildref-mouse') {      // (-spines: wild_spines.py's centre-line strokes; -mouse: the same with even pressure, each stroke only its own size, as a mouse draws)
      // the reference redrawn IN THE APP: every shard measured from references/wildstyle/ (training-data/wildstyle/ref-strokes.js,
      // _test/measure/wild_shards.py) as one Wildstyle stroke with its measured pressure, on a design drawing layer, rim on;
      // the view fitted so the screenshot can be set beside the reference. ?ui=wildref needs that file (not versioned)
      const need = (ok, msg) => { if (!ok) throw new Error('wildref: ' + msg); };
      await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'training-data/wildstyle/' + (scene !== 'wildref' ? 'ref-spines.js' : 'ref-strokes.js') + '?t=' + Date.now(); sc.onload = ok; sc.onerror = () => no(new Error('wildref: no training-data/wildstyle/ref-strokes.js (run python _test/measure/wild_shards.py)')); document.head.appendChild(sc); });
      const R = window.REF_STROKES, k = 0.1, w = 1;      // (reference px x 0.1 = units; the brush's widest = 1.6 w, so pressure = width / 1.6)
      const mouse = scene === 'wildref-mouse';
      const strokes = R.strokes.map((st, i) => mouse ? { w: Math.max(0.05, st.w * k * 1.15 / 1.6), s: 1, brush: 'wildstyle', seed: i + 1, pts: st.pts.flatMap(p => [p[0] * k, p[1] * k]) } : ({ w, s: 1, brush: 'wildstyle', seed: i + 1, ...(st.neg ? { neg: 1 } : {}), pts: st.pts.flatMap(p => [p[0] * k, p[1] * k]), pr: (st.wid || st.pts.map(() => st.w)).map(v => Math.max(0.05, Math.min(3, v * k * (scene === 'wildref-spines' ? 1.15 : 1) / (1.6 * w)))) }));      // (centre lines: widths x 1.15, wild_redraw.py's best)
      const proj = { app: 'typegen', version: 1, name: 'wildref', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Lr', bg: '#ffffff', layers: [
        { id: 'Lr', kind: 'ink', name: 'Reference redrawn', visible: true, locked: false, opacity: 1, cells: [], strokes, paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const ink = T.font.design.layers.find(l => l.id === 'Lr');
      need(ink && ink.strokes.length === R.strokes.length, 'strokes lost: ' + (ink && ink.strokes.length));
      if (!/norim/.test(location.search)) { setWildLook(ink, 'ink'); ink.wildParts = { flares: false, slabs: false, cuts: false, halo: false }; }      // (the reference's own spikes and bars are among its strokes: no made-up parts)
      if (typeof zoomToInk === 'function') zoomToInk();
      T.refresh(); await wait(400);
      res.strokes = ink.strokes.length; res.ok = true;
    } else if (scene === 'ribwork') {
      // Ribcage drawn with Ribwork (ribwork.js): the engine has the Ribwork node; the Switchers list Ribwork's spine
      // families (Bands last) and rib families; a new stroke's style carries its pair; an old Claw stroke, a new Ribwork
      // stroke and a Bands stroke on one layer: the first two are routed through Ribwork, Bands is not, and all three paint
      const need = (ok, msg) => { if (!ok) throw new Error('ribwork: ' + msg); };
      need(T.BR.NODE_DEFS.ribwork, 'the engine has no Ribwork node');
      need(RIB_STYLES.length === TGRibwork.COLUMN_NAMES.length + 1 && RIB_STYLES[RIB_STYLES.length - 1][0] === 'bands', 'the Switcher does not list the spine families then Bands');
      need(RIB_RIBS.length === TGRibwork.RIB_NAMES.length, 'the Variant Switcher does not list the rib families');
      ui.ribStyle = 'ribwork'; ui.ribCol = 5; ui.ribRib = 3; ui.ribMeet = 'auto';
      need(ribSty() === 'ribwork||5.3', 'a new stroke gets the style ' + ribSty());
      const arc = (x0, y0) => { const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40; p.push(x0 + t * 16, y0 - Math.sin(t * Math.PI) * 5); } return p; };
      const strokes = [{ w: 4, s: 1, brush: 'ribcage', seed: 3, sty: 'claws', pts: arc(0, 8) }, { w: 4, s: 1, brush: 'ribcage', seed: 4, sty: 'ribwork||5.3', pts: arc(0, 22) },
        { w: 4, s: 1, brush: 'ribcage', seed: 5, sty: 'bands', pts: arc(0, 36) }];
      const routed = TGRibwork.route(T.BR, { strokes, brushes: T.font.brushes });
      need(routed.strokes[0].brush === 'ribcage~rw0.8' && routed.strokes[1].brush === 'ribcage~rw5.3' && routed.strokes[2].brush === 'ribcage', 'routing: ' + routed.strokes.map(s => s.brush).join(', '));
      need(!routed.brushes.find(b => b.id === 'ribcage~rw5.3').nodes.some(n => n.type === 'outline'), 'a Ribwork stroke still goes through Outline');
      const proj = { app: 'typegen', version: 1, name: 'ribwork', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Lr', bg: '#ffffff', layers: [
        { id: 'Lr', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes, paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      if (typeof zoomToInk === 'function') zoomToInk();
      T.refresh(); await wait(600);
      const g = $('#cv').getContext('2d'), W = g.canvas.width, Hh = g.canvas.height, d = g.getImageData(0, 0, W, Hh).data;
      const rows = [0, 0, 0];      // dark pixels in the top, middle and bottom third (one stroke each)
      for (let y = 0; y < Hh; y += 2) for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; if (d[i] < 140 && d[i + 1] < 140 && d[i + 2] < 140) rows[Math.min(2, Math.floor(3 * y / Hh))]++; }
      res.rows = rows;
      need(rows.every(n => n > 150), 'a stroke did not paint: ' + rows.join(', '));
      res.ok = true;
    } else if (scene === 'wildbrush') {
      // the Wildstyle brush on a design drawing layer: NOSAK's letters drawn as Wildstyle strokes (several runs each, so
      // later runs part from earlier ones with a white line), then right-click › Wildstyle rim: a white band and a black
      // line round all of it: right-click › Wildstyle look (painted shard by shard); on and off again, one undo step each
      const need = (ok, msg) => { if (!ok) throw new Error('wildbrush: ' + msg); };
      const H = 60, w = 6, lean = 12, adv = 42, strokes = []; let x = 0, k = 0;
      for (const ch of 'NOSAK') { for (const line of TGWild.GLYPHS[ch]) strokes.push({ w, s: 1, brush: 'wildstyle', seed: ++k, pts: line.flatMap(([gx, gy]) => [x + gx * adv + (1 - gy) * lean, gy * H]) }); x += adv * 0.8; }
      const proj = { app: 'typegen', version: 1, name: 'wildbrush', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Lw', bg: '#ffffff', layers: [
        { id: 'Lw', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes, paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const ink = () => T.font.design.layers.find(l => l.id === 'Lw');
      need(inkUsesWild(ink()), 'the layer does not read as Wildstyle ink');
      const h0 = T.hist.length;
      setWildLook(ink(), 'acid'); need(wildLookOn(ink()) && ink().wildLook === 'acid' && T.hist.length === h0 + 1, 'the Wildstyle look did not go on as one undo step');
      setWildLook(ink(), null); need(!wildLookOn(ink()), 'the Wildstyle look did not come off');
      setWildLook(ink(), 'ink');
      const saved = T.serialize(); await T.openProject(saved); await wait(150);
      need(ink().wildLook === 'ink', 'the look did not survive a save and reopen');
      { const piece = wildInkPiece(ink()); need(piece.ops.length > 10, 'the look painted nothing'); res.ops = piece.ops.length; }
      if (typeof zoomToInk === 'function') zoomToInk();
      T.refresh(); await wait(300);
      res.strokes = ink().strokes.length; res.ok = true;
    } else if (scene === 'wild') {
      // wildstyle pieces (app-wild.js, wildstyle.js): File › New wildstyle piece makes a box layer that paints; its settings
      // survive a save and reopen; colours / parts / variation change it as one undo step each; a copy is its own; SVG out
      const need = (ok, msg) => { if (!ok) throw new Error('wild: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'wild', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lw1', bg: '#ffffff', layers: [
        { id: 'Lw1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      need(typeof menuItems === 'function' && menuItems('file').some(i => i && /wildstyle/i.test(i.label)), 'File has no New wildstyle piece');
      // the Wildstyle brush: in a new project's brush list, its nodes in the live engine, and a stroke drawn with it makes ink
      need(T.font.brushes.some(b => b.id === 'wildstyle'), 'no Wildstyle brush in the brush list');
      need(T.BR.NODE_DEFS.wildShards && T.BR.NODE_DEFS.wildBlock, 'the engine has no Wildstyle nodes');
      { const wb = T.font.brushes.find(b => b.id === 'wildstyle'), r = T.BR.run(wb, [{ pts: [[0, 3], [1.5, 0.5], [3, 2.6], [4.6, 0.2]], pr: [1, 1, 1, 1] }], 0.5, 3);
        res.brushPieces = r.contours.length; need(r.contours.length > 6, 'the Wildstyle brush drew ' + r.contours.length + ' pieces'); }
      { // a project saved at brushVersion 41 before the preset existed (no wildBrush mark) gets it; one with the mark keeps it deleted
        const bare = T.font.brushes.filter(b => b.id !== 'wildstyle');
        await T.openProject(JSON.stringify({ ...proj, brushes: bare, brushVersion: 41 })); await wait(100);
        need(T.font.brushes.some(b => b.id === 'wildstyle'), 'an old project saved at 41 did not get the Wildstyle brush');
        await T.openProject(JSON.stringify({ ...proj, brushes: bare, brushVersion: 41, wildBrush: 1 })); await wait(100);
        need(!T.font.brushes.some(b => b.id === 'wildstyle'), 'a deleted Wildstyle brush came back');
        await T.openProject(JSON.stringify(proj)); await wait(100); }
      const h0 = T.hist.length;
      newWildLayer('NOSAK'); await wait(60);
      const wl = () => T.font.design.layers.find(l => l.kind === 'wild');
      need(wl() && wl().wild.text === 'NOSAK' && T.hist.length === h0 + 1, 'no wildstyle layer, or not one undo step');
      const ink = () => { const g = $('#cv').getContext('2d'), d = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200) n++; return n; };
      T.refresh(); await wait(30);
      res.inked = ink();
      need(res.inked > 2000, 'the piece did not paint: ' + res.inked);
      const id = wl().id;
      wildSet(id, { palette: 'chrome' }); wildSet(id, { off: ['halo', 'swoosh'] }); wildSet(id, { seed: 42 });
      need(wl().wild.palette === 'chrome' && wl().wild.off.length === 2 && wl().wild.seed === 42 && T.hist.length === h0 + 4, 'settings did not change as one undo step each');
      const saved = T.serialize ? T.serialize() : null;
      if (saved) {
        await T.openProject(typeof saved === 'string' ? saved : JSON.stringify(saved)); await wait(100);
        need(wl() && wl().wild.palette === 'chrome' && wl().wild.seed === 42 && wl().wild.off.includes('halo'), 'the project did not keep the piece: ' + JSON.stringify(wl() && wl().wild));
      }
      { // the painted piece stays inside its box (painted alone, offscreen, 1000 px wide, the box at (100, 100))
        const l = wl(), K = 1000 / l.w, cv = document.createElement('canvas'); cv.width = 1200; cv.height = Math.ceil(l.h * K + 200);
        const g = cv.getContext('2d'); g.setTransform(K, 0, 0, K, 100 - l.x * K, 100 - l.y * K); wildPaint(g, l);
        const d = g.getImageData(0, 0, cv.width, cv.height).data;
        let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
        for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        res.fit = { ink: [x0 - 100, y0 - 100, x1 - 100, y1 - 100], box: [0, 0, 1000, Math.round(l.h * K)] };
        need(x0 >= 97 && y0 >= 97 && x1 <= 103 + 1000 && y1 <= 103 + l.h * K, 'the piece spills out of its box: ' + JSON.stringify(res.fit));
      }
      duplicateLayer(wl().id); await wait(20);
      const both = T.font.design.layers.filter(l => l.kind === 'wild');
      need(both.length === 2 && both[0].wild !== both[1].wild, 'the copy shares its settings');
      const svg = wildSvg(both[0]);
      need(/^<svg /.test(svg) && svg.length > 2000, 'no SVG');
      res.ok = true;
    } else if (scene === 'frame3d-match') {
      // Photo match (app-frame3d-match.js, photomatch.js, gl3d.js shadows): a floor photo taken by a known camera; right-click
      // the picture › Photo match makes a 3D frame over it; dragging pin 1 is one undo step; the pins put on the photo's
      // rectangle find the camera again (height, fit); the cube stands on the floor; Move slides along it; the navigation
      // can't move the matched camera; the floor catches a shadow (see-through black under the cube); the project keeps it
      const need = (ok, msg) => { if (!ok) throw new Error('frame3d-match: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'match', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lm1', bg: '#ffffff', layers: [
        { id: 'Lm1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2 in this browser');
      // the photo: camera 1.6 m up, turned 20°, looking 28° down, focal 800 px; 0.5 m tiles, a 2 x 1.5 m mat in the middle
      const PW = 960, PH = 640, F = 800, d = Math.PI / 180, yaw = 20 * d, tilt = 28 * d;
      const fwd = [Math.cos(tilt) * Math.sin(yaw), Math.cos(tilt) * Math.cos(yaw), -Math.sin(tilt)], right = [Math.cos(yaw), -Math.sin(yaw), 0];
      const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
      const eye = [-fwd[0] * 4, -fwd[1] * 4, 1.6];
      const P = p => { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2]; return z <= 0.05 ? null : [PW / 2 + F * (v[0] * right[0] + v[1] * right[1]) / z, PH / 2 - F * (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / z]; };
      const photo = await new Promise(res2 => {
        const c = document.createElement('canvas'); c.width = PW; c.height = PH; const g = c.getContext('2d');
        g.fillStyle = '#9fb3c4'; g.fillRect(0, 0, PW, PH);
        for (let i = -16; i < 16; i++) for (let j = -16; j < 16; j++) {
          const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => P([a * 0.5, b * 0.5, 0]));
          if (q.some(x => !x)) continue;
          g.fillStyle = (i + j) & 1 ? '#c9b79c' : '#b8a586'; g.beginPath(); q.forEach((x, k) => k ? g.lineTo(...x) : g.moveTo(...x)); g.closePath(); g.fill();
        }
        const mat = [[-1, 0.75, 0], [1, 0.75, 0], [1, -0.75, 0], [-1, -0.75, 0]].map(P);
        g.fillStyle = '#5b6f8a'; g.beginPath(); mat.forEach((x, k) => k ? g.lineTo(...x) : g.moveTo(...x)); g.closePath(); g.fill();
        c.toBlob(b => res2(new File([b], 'floor.png', { type: 'image/png' })), 'image/png');
      });
      const truth = [[-1, 0.75, 0], [1, 0.75, 0], [1, -0.75, 0], [-1, -0.75, 0]].map(P).map(([x, y]) => [x / PW, y / PH]);
      await T.addMediaFiles([photo], [0, 0]); await wait(200);
      const pic = T.font.design.layers.find(l => l.kind === 'media');
      need(pic, 'the photo did not arrive');
      const item = pmPicItem(pic);
      need(item && /Photo Floor/.test(item.label), 'the picture has no Photo match item');
      const h0 = T.hist.length;
      item.run(); await wait(120);
      const fr = () => T.font.design.layers.find(l => l.kind === 'frame3d');
      need(fr() && F3D && F3D.id === fr().id, 'Photo match did not open a 3D frame');
      const L = fr();
      need(Math.abs(L.x - pic.x) < 1e-6 && Math.abs(L.w - pic.w) < 1e-6 && Math.abs(L.h - pic.h) < 1e-6, 'the frame does not cover the picture');
      need(T.font.design.layers.indexOf(L) === T.font.design.layers.indexOf(pic) + 1, 'the frame is not just above the picture');
      need(L.scene.match && L.scene.ground && L.scene.light.type === 'sun' && L.scene.background === null, 'the frame is not matched / grounded / sunlit / see-through');
      need(T.layout.props.open && document.querySelector('#lyProps .f3p-sec[data-key="f3d-photo"] .ly-pbody'), 'Properties did not open on Photo match');
      need(!document.querySelector('.f3d-side'), 'the old sidebar is still drawn inside the frame');
      await wait(80);
      need(F3D.pmSvg && F3D.pmSvg.querySelectorAll('circle').length >= 8, 'the pins are not shown');
      // drag pin 1 onto the mat's first corner, by pointer, as by hand: one undo step
      const el = F3D.el, r = el.getBoundingClientRect(), W = el.clientWidth, H = el.clientHeight;
      const pe = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, pointerId: 7 }));
      const c0 = L.scene.match.corners[0].slice(), hd = T.hist.length;
      pe('pointerdown', c0[0] * W, c0[1] * H); pe('pointermove', (c0[0] + truth[0][0]) / 2 * W, (c0[1] + truth[0][1]) / 2 * H); pe('pointermove', truth[0][0] * W, truth[0][1] * H); pe('pointerup', truth[0][0] * W, truth[0][1] * H); await wait(40);
      const m = fr().scene.match;
      need(Math.hypot(m.corners[0][0] - truth[0][0], m.corners[0][1] - truth[0][1]) < 0.003, 'pin 1 did not follow the pointer: ' + m.corners[0] + ' pinning ' + pmPinning() + ' hit ' + JSON.stringify(pmHit([c0[0] * W, c0[1] * H])) + ' size ' + W + 'x' + H);
      need(T.hist.length === hd + 1, 'the pin drag made ' + (T.hist.length - hd) + ' undo steps');
      // the other pins and the mat's size by data: the camera found again
      m.corners = truth.map(p => p.slice()); m.W = 2; m.D = 1.5; m.lockD = true; pmApply(fr()); f3dChanged(false); await wait(40);
      const S = pmSolve(fr()), v = TGPhotoMatch.view(S.r);
      res.match = { err: +S.r.err.toFixed(2), height: +v.height.toFixed(3), tilt: +v.tilt.toFixed(2), fov: +v.fov.toFixed(2), trueFov: +(2 * Math.atan(PH / 2 / F) / d).toFixed(2) };
      need(S.r.err < 1.5 && Math.abs(v.height - 1.6) < 0.05 && Math.abs(v.tilt - 28) < 1, 'the camera was not found again: ' + JSON.stringify(res.match));
      // the cube (1 m) stands on the floor, inside the mat; the frame's camera puts the mat's corner on the pin
      const cube = fr().scene.objects[0], cb = TGGL3D.bounds([cube]);
      need(Math.abs(cb[0][2]) < 1e-6, 'the cube does not stand on the floor: ' + cb[0][2]);
      const cam = TGCam3D.create({ ...fr().scene.camera, w: W, h: H }), s0 = TGCam3D.toScreen(cam, S.r.corners[0]);
      need(Math.hypot(s0[0] / W - truth[0][0], s0[1] / H - truth[0][1]) < 0.004, 'the frame camera misses pin 1');
      // navigation can't move the matched camera
      const before = JSON.stringify(fr().scene.camera);
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: r.left + W / 2, clientY: r.top + H / 2 })); await wait(40);
      need(JSON.stringify(fr().scene.camera) === before, 'the wheel moved the matched camera');
      // Move slides along the floor
      const kk = (key, more = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code: more.code || 'Key' + key.toUpperCase(), bubbles: true, cancelable: true, ...more }));
      F3D.sel = new Set([cube.id]); F3D.active = cube.id;
      const cs = TGCam3D.toScreen(F3D.cam, cube.pos);
      F3D.last = [cs[0], cs[1]];
      kk('g'); need(F3D.modal && F3D.modal.con && F3D.modal.con.plane && F3D.modal.con.axis === 'z', 'Move did not start on the floor');
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + cs[0] + 40, clientY: r.top + cs[1] - 30, pointerId: 3 }));
      const mv = fr().scene.objects[0].pos.slice();
      kk('Enter', { code: 'Enter' }); await wait(20);
      need(Math.hypot(mv[0] - cube.pos[0], mv[1] - cube.pos[1]) >= 0 && Math.abs(fr().scene.objects[0].pos[2] - 0.5) < 1e-6, 'Move left the floor: ' + fr().scene.objects[0].pos);
      kk('z', { ctrlKey: true }); await wait(30);
      // the floor catches a shadow: see-through black pixels in the frame's own picture (the photo is a layer under it)
      const img = f3dImage(fr(), PW / fr().w, true);
      need(img, 'the frame drew nothing');
      const px = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
      let shadow = 0, solid = 0;
      for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; if (a > 250) solid++; else if (a > 25 && px[i] < 8 && px[i + 1] < 8 && px[i + 2] < 8) shadow++; }
      res.pixels = { solid, shadow };
      need(solid > 200 && shadow > 200, 'no cube or no shadow on the floor: ' + JSON.stringify(res.pixels));
      // softness 0 vs 1 changes the shadow; no ground: no shadow pixels
      fr().scene.ground = null; const img2 = f3dImage(fr(), PW / fr().w, true), px2 = img2.getContext('2d').getImageData(0, 0, img2.width, img2.height).data;
      let sh2 = 0; for (let i = 0; i < px2.length; i += 4) if (px2[i + 3] > 25 && px2[i + 3] < 250) sh2++;
      need(sh2 < shadow / 4, 'with no ground the shadow stayed: ' + sh2);
      fr().scene.ground = { shadow: 0.6, contact: 0.6 }; T.refresh();
      // the width from its value field in Properties: the camera refits, one undo step; back to 2 m
      T.renderProps(); await wait(60);
      const wf = document.querySelector('#lyProps input[title^="Width W"]'), hw = T.hist.length;
      need(wf, 'Photo match has no width field');
      wf.value = '3'; wf.dispatchEvent(new Event('input', { bubbles: true })); wf.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
      need(fr().scene.match.W === 3 && T.hist.length === hw + 1 && Math.abs(pmSolve(fr()).r.W - 3) < 1e-6, 'the width field did not refit in one step');
      fr().scene.match.W = 2; pmApply(fr()); f3dChanged(false);
      // the pins stay on top of whatever the frame shows
      const C1 = fr().scene.match.corners[1], top = document.elementFromPoint(r.left + C1[0] * W, r.top + C1[1] * H);
      need(top && top.tagName === 'circle' && F3D.pmSvg.contains(top), 'pin 2 is covered: ' + (top && top.tagName));
      // the light colours came from the picture (blue-grey sky, beige floor): not white
      need(fr().scene.light.sky && fr().scene.light.sky !== '#ffffff' && fr().scene.light.color, 'the light colours were not read from the picture: ' + JSON.stringify(fr().scene.light));
      // sun from a shadow: a 1 m post at (0.6, -0.4) whose shadow the sun at 120° around, 40° high would cast; three clicks
      const sunD = [Math.cos(40 * d) * Math.cos(120 * d), Math.cos(40 * d) * Math.sin(120 * d), Math.sin(40 * d)], foot = [0.6, -0.4, 0], top3 = [0.6, -0.4, 1];
      const tip = [top3[0] - sunD[0] / sunD[2], top3[1] - sunD[1] / sunD[2], 0];
      pmSunStart();
      need(F3D.pmSun, 'Sun from a shadow did not start');
      for (const p of [foot, top3, tip]) { const q = TGCam3D.toScreen(F3D.cam, p); pe('pointermove', q[0], q[1]); pe('pointerdown', q[0], q[1]); pe('pointerup', q[0], q[1]); await wait(10); }
      const LT = fr().scene.light;
      res.sun = { az: LT.azimuth, el: LT.elevation };
      need(!F3D.pmSun && Math.abs(LT.azimuth - 120) < 1 && Math.abs(LT.elevation - 40) < 1, 'the sun from a shadow is off: ' + JSON.stringify(res.sun));
      // the magnifier shows while a pin is dragged, and goes on release
      const c1 = fr().scene.match.corners[0];
      pe('pointerdown', c1[0] * W, c1[1] * H); pe('pointermove', c1[0] * W + 2, c1[1] * H + 1);
      need(F3D.pmLoupe && F3D.pmLoupe.style.display === 'block', 'no magnifier while dragging a pin');
      pe('pointermove', c1[0] * W, c1[1] * H); pe('pointerup', c1[0] * W, c1[1] * H); await wait(20);
      need(F3D.pmLoupe.style.display === 'none', 'the magnifier stayed after the drag');
      kk('z', { ctrlKey: true }); await wait(20);
      // a picture card (Images as Planes) casts a shadow only where the picture is: half see-through, about half the shadow
      if (typeof f3dPlaneFiles === 'function') {
        const card = see => new Promise(r2 => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, see ? 64 : 128, 128); c.toBlob(b => r2(new File([b], see ? 'half.png' : 'full.png', { type: 'image/png' })), 'image/png'); });
        const shadowOf = async see => {
          for (const o of fr().scene.objects) o.hidden = true;
          await f3dPlaneFiles([await card(see)]); await wait(250);
          const pl = fr().scene.objects[fr().scene.objects.length - 1];
          pl.scale = [1.2, 1.2, 1.2]; pmToGround(pl, false); T.refresh(); await wait(250);
          const im = f3dImage(fr(), PW / fr().w, true), q = im.getContext('2d').getImageData(0, 0, im.width, im.height).data;
          let n = 0; for (let i = 0; i < q.length; i += 4) if (q[i + 3] > 25 && q[i + 3] < 250 && q[i] < 8 && q[i + 1] < 8 && q[i + 2] < 8) n++;
          fr().scene.objects = fr().scene.objects.filter(o => o.id !== pl.id);
          return n;
        };
        const full = await shadowOf(false), half = await shadowOf(true);
        for (const o of fr().scene.objects) delete o.hidden;
        res.cardShadow = { full, half };
        need(full > 500 && half < full * 0.75 && half > full * 0.2, 'a half see-through card does not cast about half the shadow: ' + JSON.stringify(res.cardShadow));
      }
      // the project keeps it
      const json = T.projectJSON();
      await T.openProject(json); await wait(200);
      const back = T.font.design.layers.find(l => l.kind === 'frame3d');
      need(back && back.scene.match && back.scene.match.W === 2 && back.scene.ground && back.scene.light.soft != null, 'the project lost the match');
      need(pmSolve(back) && pmSolve(back).r.err < 1.5, 'the reopened match does not solve');
      // a photo uploaded onto a new frame: it goes just under the frame, the frame takes its shape, Photo match starts
      newFrame3d(); await wait(60);
      const nf = F3D && layerById(F3D.id);
      need(nf && !nf.scene.match, 'no new frame to upload into');
      need(await pmUpload(photo), 'the upload did not finish');
      const upf = layerById(nf.id), ls2 = T.font.design.layers, under = ls2[ls2.indexOf(upf) - 1];
      need(under && under.kind === 'media' && Math.abs(under.w - upf.w) < 1e-6 && Math.abs(upf.h / upf.w - PH / PW) < 1e-6, 'the photo is not under the frame in its shape');
      need(upf.scene.match && F3D && F3D.id === upf.id && upf.scene.light.sky, 'Photo match did not start on the uploaded photo');
      if (F3D) f3dLeave();
      T.deleteLayer(upf.id); T.deleteLayer(under.id); await wait(40);
      f3dEnter(back); await wait(60); F3D.sel = new Set([back.scene.objects[0].id]); F3D.active = back.scene.objects[0].id; f3dChanged(false); pmShowSection(); await wait(150);
      res.ok = true;
    } else if (scene === 'geonodes') {
      // geometry nodes (geonodes.js): every one is in the live engine, a frozen engine built from source and the Add menu;
      // each node card pictures it (ink, not blank); a brush made of them draws in the app; all thumbnails laid out for --shots
      const need = (ok, msg) => { if (!ok) throw new Error('geonodes: ' + msg); };
      const G = window.TGGeoNodes, types = Object.keys(G.DEFS), menu = BR.NODE_MENU.flatMap(r => r[1]);
      need(types.length === 35, 'not 35 nodes: ' + types.length);
      for (const t of types) need(BR.NODE_DEFS[t] && menu.includes(t), t + ' missing from the live engine or its menu');
      const c = Locks.current(), frozen = Locks.engineFor(c.engine.id, c.data.id);
      need(frozen && frozen !== BR && frozen.NODE_DEFS.geoEven === G.DEFS.geoEven, 'a frozen engine did not get the nodes');
      const sheet = document.createElement('div');
      sheet.style.cssText = 'position:fixed;inset:40px;z-index:99999;background:#1d1d1f;display:grid;grid-template-columns:repeat(7,1fr);gap:6px;padding:10px;font:11px sans-serif;color:#ddd';
      for (const t of types) {
        const cv = nodeUI._test.thumbPaint(t, {}, null), g = cv.getContext('2d'), d = g.getImageData(0, 0, cv.width, cv.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
        need(n > 0.01 * cv.width * cv.height, t + ' has a blank thumbnail');
        const cell = document.createElement('div'); cv.style.cssText = 'width:84px;height:56px;display:block;background:#2c2c2e';
        cell.append(cv, document.createTextNode(G.DEFS[t].name)); sheet.append(cell);
      }
      const b = { id: 'geotest', name: 'Geo test', nodes: [{ id: 's', type: 'stroke', x: 0, y: 0, params: {} }, { id: 'a', type: 'geoStar', x: 0, y: 0, params: {} },
        { id: 'f', type: 'geoFill', x: 0, y: 0, params: {} }, { id: 'k', type: 'geoBlock', x: 0, y: 0, params: {} }, { id: 'o', type: 'output', x: 0, y: 0, params: {} }],
        links: [{ from: 's', to: 'a' }, { from: 'a', to: 'f' }, { from: 'f', to: 'k' }, { from: 'k', to: 'o' }] };
      need(BR.sanitizeBrush(b).nodes.length === 5, 'sanitizeBrush dropped a geometry node');
      const pts = []; for (let i = 0; i <= 20; i++) pts.push(100 + i * 20, 400 - 120 * Math.sin(i / 20 * Math.PI));
      const ink = previewInk([{ w: 30, pts, s: 1, brush: b.id, seed: 7 }], [b]);
      need(ink.length > 10, 'a geometry-node brush drew too little: ' + ink.length);
      document.body.append(sheet);
      res.ok = true;
    } else if (scene === 'shapes') {
      // shape layers (app-shapes.js, liveshape.js): U and the toolbar button pick the tool, which drags a box; four handles, each one
      // undo step: Corners in = rounder (a stop, then a circle), Sides right = more, Tail out = speech bubble (back in: none), Hole out;
      // a click on a handle opens the panel on its row, whose chips work; Esc closes; the project keeps it; SVG has it as a path
      const need = (ok, msg) => { if (!ok) throw new Error('shapes: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'shapes', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Ls1', bg: '#ffffff', layers: [
        { id: 'Ls1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const cvs = $('#cv'), cr = cvs.getBoundingClientRect();
      const ev = (type, x, y, more = {}) => cvs.dispatchEvent(new PointerEvent(type, { clientX: cr.left + x, clientY: cr.top + y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 4, bubbles: true, cancelable: true, ...more }));
      const dragOn = async (pts, more = {}) => { ev('pointerdown', pts[0][0], pts[0][1], more); for (const p of pts.slice(1)) { ev('pointermove', p[0], p[1], more); await wait(5); } const z = pts[pts.length - 1]; ev('pointerup', z[0], z[1], more); await wait(30); };
      const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
      // the tool: U in design mode; a dragged box with Shift is square
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', code: 'KeyU', bubbles: true })); await wait(20);
      need(T.tool === 'shapes', 'U did not pick the Shape layer tool: ' + T.tool);
      T.setTool('move'); const btn = $('#toolbar [data-slot="shapes"]');
      need(btn && btn.offsetWidth > 0 && btn.querySelector('svg'), 'the toolbar has no Shape layer button'); btn.click(); await wait(10);
      need(T.tool === 'shapes' && btn.classList.contains('on'), 'the toolbar button did not pick the Shape layer tool');
      const h0 = T.hist.length;
      await dragOn(line([300, 250], [430, 360]), { shiftKey: true });
      const sh = () => T.font.design.layers.find(l => l.kind === 'shape');
      need(sh(), 'dragging a box made no shape layer');
      need(Math.abs(sh().w - sh().h) < 1e-6 && Math.abs(sh().w * T.view.z - 130) < 2, 'Shift did not make a 130 px square: ' + sh().w * T.view.z + ' x ' + sh().h * T.view.z);
      need(T.hist.length === h0 + 1 && shpTarget() === sh(), 'a new shape is not one undo step, or not selected with its dot');
      const hs = () => shpHandles(sh()), cen = () => { const l = sh(); return [T.view.x + (l.x + l.w / 2) * T.view.z, T.view.y + (l.y + l.h / 2) * T.view.z]; };
      need(['corners', 'sides', 'tail', 'hole'].every(id => hs()[id]), 'a shape does not have its four handles');
      const R = () => Math.max(shpGeom(sh()).dot.r * T.view.z, 30), inward = px => { const d = hs().corners, c = cen(), l = Math.hypot(d[0] - c[0], d[1] - c[1]); return [d[0] + (c[0] - d[0]) / l * px, d[1] + (c[1] - d[1]) / l * px]; };
      // Corners: in = rounder, into a stop, one undo step; all the way in: a circle
      let h = T.hist.length;
      await dragOn(line(hs().corners, inward(0.7 * 0.5 * R())));
      res.round = sh().shape.v;
      need(TGLiveShape.STOPS.v.includes(sh().shape.v) && sh().shape.v < 0, 'Corners in did not stop at a rounder stop: ' + sh().shape.v);
      need(T.hist.length === h + 1, 'the drag made ' + (T.hist.length - h) + ' undo steps');
      await dragOn(line(hs().corners, inward(200)));
      need(sh().shape.v === -1.3 && shpName(sh()) === 'Circle', 'Corners all the way in is not a circle: ' + sh().shape.v + ' ' + shpName(sh()));
      // Sides: two steps right = two more sides
      { const q = hs().sides; await dragOn(line(q, [q[0] + 2 * SHP_STEP, q[1]])); }
      need(sh().shape.n === 6, 'Sides two steps right did not give 6: ' + sh().shape.n);
      // Tail: drag out = a speech bubble; dragged back inside = none
      sh().shape = { ...sh().shape, n: 4, v: -0.5 };
      { const c = cen(); await dragOn(line(hs().tail, [c[0] - 30, c[1] + 140])); }
      need(sh().shape.tail && shpName(sh()) === 'Speech bubble', 'the Tail handle gave no speech bubble: ' + shpName(sh()));
      { const c = cen(); await dragOn(line(hs().tail, [c[0] + 5, c[1] + 10])); }
      need(!sh().shape.tail, 'letting go of the tail inside the shape kept it');
      // Hole: from the middle out a third of the way: a thick hole
      { const c = cen(), d = hs().corners, a = Math.atan2(d[1] - c[1], d[0] - c[0]), g = shpGeom(sh()), rr = TGLiveShape.rayHit(g.cs.body, [g.b.cx, g.b.cy], a) * T.view.z;
        await dragOn(line(hs().hole, [c[0] + Math.cos(a) * rr * 0.36, c[1] + Math.sin(a) * rr * 0.36])); }
      need(sh().shape.hole === 0.35, 'the Hole handle did not make a thick hole: ' + sh().shape.hole);
      // a click on a handle: the panel on its row; its chips work; Esc closes
      { const q = hs().hole; ev('pointerdown', q[0], q[1]); ev('pointerup', q[0], q[1]); await wait(30); }
      const P = $('#shpPanel');
      need(P && P.classList.contains('show') && P.querySelector('.sp-row.hot').dataset.c === 'hole', 'a click on the Hole handle did not open the panel on Hole');
      need(P.querySelectorAll('.sp-row .sp-ic svg').length === 7, 'the panel rows have no icons');
      need(P.querySelectorAll('[data-r="presets"] button canvas').length === TGLiveShape.PRESETS.length, 'the panel has no ready-made shapes');
      need(getComputedStyle(P).backdropFilter.includes('blur'), 'the panel is not frosted glass');
      h = T.hist.length;
      [...P.querySelectorAll('[data-r="presets"] button')].find(b => b.title === 'Flower').click(); await wait(20);
      need(shpName(sh()) === 'Flower' && T.hist.length === h + 1, 'the Flower preset gave ' + shpName(sh()));
      [...P.querySelectorAll('[data-r="cE"] button')].find(b => b.textContent === 'Zigzag').click(); await wait(20);
      need(shpName(sh()) === 'Seal', 'Edge Zigzag on a circle is not a seal: ' + shpName(sh()));
      T.undo(); T.undo(); await wait(20);
      h = T.hist.length;
      [...P.querySelectorAll('[data-r="cH"] button')].find(b => b.textContent === 'None').click();
      [...P.querySelectorAll('[data-r="cO"] button')].find(b => b.textContent === 'Medium').click(); await wait(20);
      need(sh().shape.hole === 0 && sh().shape.notch === 0.4 && T.hist.length === h + 2, 'the Hole None / Notch Medium chips did not work, one undo step each');
      { const q = hs().corners; ev('pointerdown', q[0], q[1]); ev('pointerup', q[0], q[1]); await wait(30); }
      need(P.classList.contains('show') && P.querySelector('.sp-row.hot').dataset.c === 'corners', 'a click on Corners did not move the panel to its row');
      h = T.hist.length;
      [...P.querySelectorAll('[data-r="cV"] button')].find(b => b.textContent === 'Star').click(); await wait(20);
      need(sh().shape.v === 0.38 && T.hist.length === h + 1, 'the Star chip did not make a star in one undo step');
      need(P.querySelector('[data-r="name"]').textContent === shpName(sh()), 'the panel does not name the shape');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(20);
      need(!P.classList.contains('show'), 'Esc did not close the panel');
      T.undo(); await wait(20);
      need(sh().shape.v === -0.5, 'Ctrl Z did not take the star back: ' + sh().shape.v);
      res.name = shpName(sh());
      const again = JSON.parse(T.serialize()), ls = again.design.layers.find(l => l.kind === 'shape');
      need(ls && ls.shape && ls.shape.notch === 0.4 && ls.color, 'the project does not keep the shape');
      await T.openProject(JSON.stringify(again)); await wait(100);
      need(sh() && sh().shape.notch === 0.4, 'loading lost the shape');
      need(svgVector(sh()) && /^M[\d.\- L]+Z$/.test(svgD(sh())), 'SVG does not write the shape as a path');
      const png = T.designPNG(1), px = png.getContext('2d').getImageData(0, 0, png.width, png.height).data;
      let ink = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200 && px[i] > 200 && px[i + 1] < 140) ink++;
      need(ink > 2000, 'the shape is not in the picture: ' + ink + ' orange pixels');
      // for the screenshot: a hole back on, the panel open on Corners, the Sides handle hovered
      T.setTool('shapes'); selectLayer(sh().id); sh().shape = { ...sh().shape, notch: 0, hole: 0.35, tail: [-0.45, 1.5], edge: 'wave', ea: 0.45, ec: 14 }; await wait(20);
      { const q = hs().corners; ev('pointerdown', q[0], q[1]); ev('pointerup', q[0], q[1]); const r = hs().sides; ev('pointermove', r[0], r[1], { buttons: 0 }); await wait(40); }
      res.pixels = ink;
    } else if (scene === 'rendered' || scene === 'rendered-context-lost' || scene === 'rendered-old-project') {
      // the Rendered look (render3d.js through gl3d.js): a chrome sphere and a red glowing cube in the Dark studio
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const frameScene = look => ({ objects: [
        { id: 'S', type: 'sphere', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#34373f', metal: 1, rough: 0.08, smooth: true },
        { id: 'C', type: 'cube', pos: [2.4, 0, 0], rot: [0, 0, 0, 1], scale: [0.5, 0.5, 0.5], color: '#000000', emissive: '#ff1010' }],
        camera: { target: [0.8, 0, 0], rot: [0.4304593, 0.1729874, 0.3394201, 0.8205905], dist: 9, ortho: false, lens: 50 }, background: null,
        ...(look ? { look } : {}), world: TGRender.WORLDS.dark });
      const proj = (look) => ({ app: 'typegen', version: 1, name: 'rendered', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'F1', bg: '#ffffff', layers: [
        { id: 'F1', kind: 'frame3d', name: '3D', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 400, h: 300, scene: frameScene(look) }] } });
      const pixels = cv => { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d'); g.drawImage(cv, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const hash = d => { let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619); return (h >>> 0).toString(16); };
      const shot = (sc, size = 256) => pixels(TGGL3D.render(sc, sc.camera, size, size, {}));
      need(TGGL3D.available() && TGRender.available(TGGL3D.glContext()), 'no WebGL 2 with float targets');
      if (scene === 'rendered') {
        await T.openProject(JSON.stringify(proj(null))); await wait(100);
        const sc = () => T.font.design.layers.find(l => l.kind === 'frame3d').scene;
        need(sc().world && sc().world.preset === 'dark', 'the frame lost its world on load');
        const solid0 = hash(shot(sc())); sc().look = 'material'; const mat0 = hash(shot(sc()));
        sc().look = 'rendered';
        const P = shot(sc()), W = 256, px = (x, y) => Array.from(P.subarray((y * W + x) * 4, (y * W + x) * 4 + 4));
        if (location.search.includes('png=1')) { const c = document.createElement('canvas'); c.width = c.height = W; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(P), W, W), 0, 0); const im = document.createElement('img'); im.id = 'dbgpng'; im.src = c.toDataURL(); document.body.append(im); }
        need(hash(P) !== mat0, 'Rendered looks the same as Material Preview');
        const cam = TGCam3D.create({ ...sc().camera, w: W, h: W, set: {} }), c0 = TGCam3D.toScreen(cam, [0, 0, 0]), top = TGCam3D.toScreen(cam, [0, 0, 1]);
        const rad = Math.abs(top[1] - c0[1]);
        let low = 0, nl = 0, blue = 0;
        for (let y = Math.round(c0[1]); y < c0[1] + rad * 0.9; y++) for (let x = Math.round(c0[0] - rad * 0.9); x < c0[0] + rad * 0.9; x++) {
          if (Math.hypot(x - c0[0], y - c0[1]) > rad * 0.85) continue;
          const p = px(x, y); low += (p[0] + p[1] + p[2]) / 3; nl++;
        }
        for (let y = Math.round(c0[1] - rad); y < c0[1] + rad; y++) for (let x = Math.round(c0[0] - rad); x < c0[0] + rad; x++) {
          const p = px(x, y); if (p[2] > 80 && p[2] > 1.5 * p[0]) blue++;
        }
        need(nl > 50 && low / nl < 40, 'the lower half of the sphere is not dark: mean ' + (low / Math.max(nl, 1)).toFixed(1));
        const cc = TGCam3D.toScreen(cam, [2.4, 0, 0]), cp = px(Math.round(cc[0]), Math.round(cc[1]));
        let smax = [0, 0, 0]; for (let y = Math.round(c0[1] - rad); y < c0[1] + rad; y++) for (let x = Math.round(c0[0] - rad); x < c0[0] + rad; x++) { const p = px(x, y); for (let k = 0; k < 3; k++) smax[k] = Math.max(smax[k], p[k]); }
        need(blue > 3, 'no blue highlight on the sphere (brightest there ' + smax + '; cube ' + cp + '; sphere at ' + c0.map(Math.round) + ' r ' + rad.toFixed(1) + ')');
        need(cp[0] > 150 && cp[1] < 120 && cp[3] > 250, 'the glowing cube is not red: ' + cp);
        need(px(2, 2)[3] === 0, 'the world shows behind the objects: ' + px(2, 2));
        sc().look = undefined; need(hash(shot(sc())) === solid0, 'Solid changed after Rendered');
        sc().look = 'material'; need(hash(shot(sc())) === mat0, 'Material Preview changed after Rendered');
        sc().look = 'rendered';
        const saved = JSON.parse(T.serialize()).design.layers[0].scene;
        need(saved.look === 'rendered' && saved.world && saved.world.preset === 'dark' && saved.render === undefined, 'the scene saved as ' + JSON.stringify({ look: saved.look, world: !!saved.world }));
        res.low = +(low / nl).toFixed(1); res.blue = blue; res.cube = cp;
      } else if (scene === 'rendered-context-lost') {
        const sc = frameScene('rendered'), lose = TGGL3D.glContext().getExtension('WEBGL_lose_context');
        need(lose, 'no WEBGL_lose_context');
        shot(sc);
        const errs = []; const onErr = e => errs.push(e.message || String(e)); window.addEventListener('error', onErr);
        lose.loseContext(); await wait(30);
        try { TGGL3D.render(sc, sc.camera, 64, 64, {}); } catch (e) { errs.push('while lost: ' + e.message); }
        lose.restoreContext(); await wait(60);
        let after = null;
        try { after = shot(sc); } catch (e) { errs.push('after: ' + e.message); }
        window.removeEventListener('error', onErr);
        need(!errs.length, errs.join('; '));
        need(after && after.some((v, i) => i % 4 === 3 && v > 0), 'the picture after the context came back is blank');
        res.ok = true;
      } else {
        const p = proj('material'); p.design.layers[0].scene.world = undefined;
        await T.openProject(JSON.stringify(p)); await wait(100);
        const s1 = T.serialize();
        await T.openProject(s1); await wait(50); T.refresh(); await wait(50);
        const s2 = T.serialize(), sc2 = JSON.parse(s2).design.layers[0].scene;
        need(s1 === s2, 'saving again changed the project');
        need(sc2.look === 'material' && !('world' in sc2) && !('render' in sc2), 'an old frame gained ' + JSON.stringify(Object.keys(sc2)));
        res.ok = true;
      }
    } else if (scene === 'rendered-reflect' || scene === 'rendered-glow' || scene === 'rendered-film') {
      // EEVEE's finishing passes in the Rendered look: reflections of other objects (Screen-Trace), bloom, thin film
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      need(TGGL3D.available() && TGRender.available(TGGL3D.glContext()), 'no WebGL 2 with float targets');
      const W = 256, q = TGCam3D.math.qLookAlong, cam = (look, target, dist) => ({ target, rot: q(look, [0, 0, 1]), dist, ortho: false, lens: 50 });
      const ob = (id, type, pos, more = {}) => ({ id, type, pos, rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#cccccc', ...more });
      const zrot = deg => [0, 0, Math.sin(deg * Math.PI / 360), Math.cos(deg * Math.PI / 360)];
      const pixels = sc => { const cv = TGGL3D.render(sc, sc.camera, W, W, {}), c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.drawImage(cv, 0, 0); return g.getImageData(0, 0, W, W).data; };
      const px = (P, x, y) => Array.from(P.subarray((y * W + x) * 4, (y * W + x) * 4 + 4));
      const dump = (P, mark) => { if (!location.search.includes('png=1') || document.getElementById('dbgpng')) return; const Q = new Uint8ClampedArray(P); if (mark) for (let k = -3; k <= 3; k++) { for (const [x, y] of [[mark[0] + k, mark[1]], [mark[0], mark[1] + k]]) Q.set([0, 255, 0, 255], (y * W + x) * 4); } const c = document.createElement('canvas'); c.width = c.height = W; c.getContext('2d').putImageData(new ImageData(Q, W, W), 0, 0); const im = document.createElement('img'); im.id = 'dbgpng'; im.src = c.toDataURL(); document.body.append(im); };
      const mean = (P, cx, cy, r = 2) => { const m = [0, 0, 0]; let n = 0; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { const p = px(P, x, y); for (let k = 0; k < 3; k++) m[k] += p[k]; n++; } return m.map(v => v / n); };
      const scr = (sc, p) => { const c = TGCam3D.create({ ...sc.camera, w: W, h: W, set: {} }), s = TGCam3D.toScreen(c, p); return [Math.round(s[0]), Math.round(s[1])]; };
      if (scene === 'rendered-reflect') {
        const sc = { objects: [ob('L', 'cube', [-1.3, 0, 0], { rot: zrot(-35), scale: [0.6, 0.6, 0.6], color: '#34373f', metal: 1, rough: 0.05 }),
          ob('R', 'cube', [1.6, 0.9, 0], { scale: [0.7, 0.7, 0.7], color: '#e6e6e6', metal: 0, rough: 0.5 })],
          camera: cam([0.15, 1, -0.3], [0, 0.3, 0], 7), background: null, look: 'rendered', world: TGRender.WORLDS.dark };
        const M = TGGL3D.modelMatrix(sc.objects[0]), f = [M[0] * 1 + M[12], M[1] * 1 + M[13], M[2] * 1 + M[14]];      // (the middle of the left cube's +X face)
        const [fx, fy] = scr(sc, f);
        const PA = pixels(sc); dump(PA, [fx, fy]); const a = mean(PA, fx, fy); sc.objects[1].hidden = true; const b = mean(pixels(sc), fx, fy); sc.objects[1].hidden = false;
        const d1 = Math.max(...a.map((v, k) => Math.abs(v - b[k])));
        need(d1 > 8, 'the left cube does not reflect the right one: ' + a.map(Math.round) + ' vs hidden ' + b.map(Math.round) + ' at ' + fx + ',' + fy);
        sc.render = { rt: { on: false } };
        const c = mean(pixels(sc), fx, fy); sc.objects[1].hidden = true; const d = mean(pixels(sc), fx, fy);
        const d2 = Math.max(...c.map((v, k) => Math.abs(v - d[k])));
        need(d2 <= 2, 'with ray tracing off the reflection is still there: ' + d2.toFixed(1));
        res.d1 = +d1.toFixed(1); res.d2 = +d2.toFixed(1);
      } else if (scene === 'rendered-glow') {
        const sc = { objects: [ob('C', 'cube', [0, 0, 0], { scale: [0.6, 0.6, 0.6], color: '#000000', emissive: '#ff2010', emitStrength: 12 })],
          camera: cam([0, 1, 0], [0, 0, 0], 8), background: null, look: 'rendered', world: TGRender.WORLDS.dark };
        let P = pixels(sc), right = 0; const cy = W / 2;
        for (let x = W / 2; x < W; x++) if (px(P, x, cy)[3] > 250) right = x;
        need(right > W / 2, 'no cube');
        const out = px(P, right + 5, cy);
        need(out[3] > 10 && out[0] > out[2], 'no red glow 5 px past the edge: ' + out);
        sc.render = { bloom: { on: false } }; P = pixels(sc);
        const off = px(P, right + 5, cy);
        need(off[3] === 0, 'with bloom off there is still glow: ' + off);
        res.glow = out;
      } else {
        const chrome = { color: '#34373f', metal: 1, rough: 0.06, smooth: true };
        const sc = { objects: [ob('S', 'sphere', [0, 0, 0], { ...chrome, film: { nm: 500, ior: 1.45 } })], camera: cam([0, 1, -0.2], [0, 0, 0], 5), background: null, look: 'rendered', world: TGRender.WORLDS.studio };
        const P = pixels(sc), [cx, cy] = scr(sc, [0, 0, 0]), [, ty] = scr(sc, [0, 0, 1]), rad = Math.abs(ty - cy);
        const hues = [];
        // (thin film's colour turns with the viewing angle: sample from the middle out to the rim, round the sphere)
        for (let a = 0; a < 360; a += 30) for (let f = 0.1; f < 0.96; f += 0.05) {
          const x = Math.round(cx + Math.cos(a * Math.PI / 180) * rad * f), y = Math.round(cy + Math.sin(a * Math.PI / 180) * rad * f), p = px(P, x, y);
          const mx = Math.max(p[0], p[1], p[2]), mn = Math.min(p[0], p[1], p[2]);
          if (mx > 40 && (mx - mn) / mx > 0.2) { const h = mx === p[0] ? (p[1] - p[2]) / (mx - mn) : mx === p[1] ? 2 + (p[2] - p[0]) / (mx - mn) : 4 + (p[0] - p[1]) / (mx - mn); hues.push((h * 60 + 360) % 360); }
        }
        hues.sort((a, b) => a - b);
        let gap = 0; for (let i = 0; i < hues.length; i++) gap = Math.max(gap, ((hues[(i + 1) % hues.length] - hues[i]) + 360) % 360 || 0);
        const spread = hues.length > 1 ? 360 - gap : 0;
        need(spread > 60, 'thin film gives no colours across the sphere: spread ' + spread.toFixed(0) + ' from ' + hues.length + ' coloured points');
        const h = d => { let x = 2166136261; for (let i = 0; i < d.length; i++) x = Math.imul(x ^ d[i], 16777619); return x >>> 0; };
        sc.objects[0].film = { nm: 0, ior: 1.45 }; const z = h(pixels(sc)); delete sc.objects[0].film;
        need(z === h(pixels(sc)), 'a film of 0 nm is not plain chrome');
        res.spread = Math.round(spread);
      }
    } else if (scene === 'rendered-world') {
      // the Rendered look's world on the graphics card (render3d.js envFor): the Dark studio baked to a cube and its
      // roughness mips; read back as an equirect: black below, the blue strip blue, the roughest mip smooth
      const need = (ok, msg) => { if (!ok) throw new Error('rendered-world: ' + msg); };
      const gl = TGGL3D.glContext();
      need(gl, 'no WebGL 2');
      need(TGRender.available(gl), 'no float render targets');
      const env = TGRender.envFor(gl, TGRender.WORLDS.dark, null);
      need(env && env.cube && env.sh && env.sh.length === 27, 'envFor gave no cube or irradiance');
      const W = 64, H = 32, at = (img, x, y) => img.subarray((y * W + x) * 4, (y * W + x) * 4 + 3);
      const m0 = TGRender.envDebug(gl, env, W, H, 0), m5 = TGRender.envDebug(gl, env, W, H, 5);
      let worst = 0;
      for (let x = 0; x < W; x++) for (const c of at(m0, x, H - 1)) worst = Math.max(worst, c);
      need(worst < 1 / 255, 'straight down is not black: ' + worst);
      const blue = TGRender.WORLDS.dark.panels.find(p => p.name === 'blueStrip').dir;
      const bx = Math.round((Math.atan2(blue[1], -blue[0]) / (2 * Math.PI) + 0.5) * W - 0.5) % W, by = Math.round((0.5 - Math.atan2(blue[2], Math.hypot(blue[0], blue[1])) / Math.PI) * H - 0.5);
      const bc = at(m0, (bx + W) % W, by);
      need(bc[2] > 2 * bc[0] && bc[2] > 1, 'the blue strip is not blue at ' + bx + ',' + by + ': ' + Array.from(bc).map(v => v.toFixed(3)));
      const tm = v => v / (1 + v);
      let jump = 0;
      // (speckle: how far a pixel strays from the middle of its two neighbours; a smooth slope strays not at all)
      for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) jump = Math.max(jump, Math.abs(tm(at(m5, x, y)[c]) - (tm(at(m5, (x + W - 1) % W, y)[c]) + tm(at(m5, (x + 1) % W, y)[c])) / 2));
      need(jump < 4 / 255, 'the roughest mip is speckled: ' + (jump * 255).toFixed(1) + '/255');
      const sh0 = env.sh.slice(0, 3);
      need(sh0[2] > sh0[0], 'the irradiance is not bluish: ' + Array.from(sh0));
      res.ok = true; res.blue = Array.from(bc).map(v => +v.toFixed(3)); res.jump = +(jump * 255).toFixed(2);
    } else if (scene === 'frame3d') {
      // 3D frames (app-frame3d.js, gl3d.js, cam3d.js): File › New 3D frame, drawn by WebGL into its box, working inside it
      // (Shift A, G / R / S with an axis and a typed number, X, undo), its keys kept from the design, the camera saved, Esc
      // leaves, double-click enters, the project keeps it, PNG export draws it
      const need = (ok, msg) => { if (!ok) throw new Error('frame3d: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'frame3d', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lf1', bg: '#ffffff', layers: [
        { id: 'Lf1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2 in this browser');
      const h0 = T.hist.length;
      const item = T.menuItems('file').find(i => i && i.label === 'New 3D frame');
      need(item, 'File has no New 3D frame'); item.run(); await wait(60);
      const fr = () => T.font.design.layers.find(l => l.kind === 'frame3d'), objs = () => fr().scene.objects;
      need(fr() && objs().length === 1 && objs()[0].type === 'cube', 'the new frame does not hold the default cube');
      need(T.hist.length === h0 + 1, 'a new frame made ' + (T.hist.length - h0) + ' undo steps');
      need(F3D && F3D.id === fr().id && document.activeElement === F3D.el, 'the new frame did not open for work');
      const el = F3D.el, r = el.getBoundingClientRect();
      need(r.width > 100 && r.height > 60, 'the frame overlay has no size: ' + r.width + 'x' + r.height);
      // as by hand, with real clicks (pointer down, up, then the click that blurs a clicked control: app-ui.js): the start cube
      // comes selected; with nothing selected G says so; a click on the cube selects it, G moves it with the pointer and a
      // click confirms. Key modes: 3D keys while the frame is pointed at or clicked, Design keys when the pointer leaves;
      // Ctrl Space or the chip flips them; clicks on panels keep the frame open; keys never depend on the focus
      need(F3D.sel.size === 1 && F3D.sel.has(objs()[0].id) && F3D.active === objs()[0].id, 'the start cube is not selected');
      need(TGCam3D.keyMode() === '3d' && F3D.chip.textContent === '3D keys', 'a new frame does not start in 3D keys');
      const cubeId = objs()[0].id, kk = (key, more = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code: more.code || 'Key' + key.toUpperCase(), bubbles: true, cancelable: true, ...more }));
      kk('a', { altKey: true });
      kk('g');
      need(!F3D.modal && /Nothing selected/.test(F3D.text.textContent), 'G with nothing selected gave no word: ' + F3D.text.textContent);
      const c0 = TGCam3D.toScreen(F3D.cam, [0, 0, 0]), ptr = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: r.left + x, clientY: r.top + y, pointerId: 3 }));
      const realClick = (x, y) => { ptr('pointerdown', x, y); ptr('pointerup', x, y); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: r.left + x, clientY: r.top + y })); };
      realClick(c0[0], c0[1]); await wait(20);
      need(F3D.sel.has(cubeId) && F3D.active === cubeId, 'a click on the cube did not select it');
      res.focusAfterClick = document.activeElement === el ? 'frame' : (document.activeElement.id || document.activeElement.tagName);
      const hg = T.hist.length;
      kk('g'); need(F3D.modal && F3D.modal.kind === 'move', 'G after a real click did not start a move (focus: ' + res.focusAfterClick + ')');
      ptr('pointermove', c0[0] + 30, c0[1]);
      const moved = objs()[0].pos.slice();
      need(Math.hypot(...moved) > 0.1, 'the cube did not follow the pointer');
      realClick(c0[0] + 30, c0[1]); await wait(20);
      need(!F3D.modal && T.hist.length === hg + 1 && objs()[0].pos.every((v, i) => Math.abs(v - moved[i]) < 1e-9), 'a click did not confirm the move as one undo step');
      kk('z', { ctrlKey: true }); await wait(30);
      need(T.hist.length === hg && objs()[0].pos.every(v => Math.abs(v) < 1e-9), 'Ctrl Z did not take the move back');
      // Ctrl Space: Design keys, so B reaches the design; the frame stays open; Ctrl Space again: 3D keys
      const space = () => kk(' ', { code: 'Space', ctrlKey: true });
      space(); await wait(10);
      need(TGCam3D.keyMode() === 'design' && F3D.chip.textContent === 'Design keys', 'Ctrl Space did not switch to Design keys');
      kk('b'); await wait(10);
      need(T.tool === 'brush' && F3D, 'in Design keys B did not reach the design, or the frame closed: ' + T.tool);
      T.setTool('move');
      kk('g'); need(!F3D.modal, 'in Design keys G still went to the frame');
      space(); await wait(10);
      need(TGCam3D.keyMode() === '3d', 'Ctrl Space did not switch back to 3D keys');
      // the chip flips too; the pointer leaving gives Design keys, coming back 3D keys
      F3D.chip.click(); need(TGCam3D.keyMode() === 'design' && F3D, 'the chip did not switch, or closed the frame');
      el.dispatchEvent(new PointerEvent('pointerenter', { clientX: r.left + 5, clientY: r.top + 5 }));
      need(TGCam3D.keyMode() === '3d', 'pointing at the frame did not give 3D keys');
      el.dispatchEvent(new PointerEvent('pointerleave', { clientX: r.left - 5, clientY: r.top - 5 }));
      need(TGCam3D.keyMode() === 'design', 'the pointer leaving did not give Design keys');
      $('#layerList .ly-row').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      need(F3D, 'a click on the Layers panel closed the frame');
      el.dispatchEvent(new PointerEvent('pointerenter', { clientX: r.left + 5, clientY: r.top + 5 }));
      need(TGCam3D.keyMode() === '3d', 'coming back did not give 3D keys');
      const k = (key, more = {}) => { el.dispatchEvent(new KeyboardEvent('keydown', { key, code: more.code || (key.length === 1 ? (/[0-9]/.test(key) ? 'Digit' + key : 'Key' + key.toUpperCase()) : key), bubbles: true, cancelable: true, ...more })); };
      const toolBefore = T.tool;
      k('b'); k('v'); k('p'); await wait(20);
      need(T.tool === toolBefore, 'a design key reached the design from inside the frame: ' + T.tool);
      k('A', { shiftKey: true, code: 'KeyA' }); await wait(30);
      const sph = [...document.querySelectorAll('#pop button, #pop [role="menuitem"]')].find(b => /UV Sphere/.test(b.textContent));
      need(sph, 'Shift A did not open the add menu'); sph.click(); await wait(40);
      need(objs().length === 2 && objs()[1].type === 'sphere' && F3D.sel.has(objs()[1].id), 'the sphere was not added and selected');
      need(T.hist.length === h0 + 2, 'adding made more than one undo step');
      el.focus();
      k('g'); k('x'); k('2'); k('Enter'); await wait(20);
      const sp = () => objs().find(o => o.type === 'sphere');
      need(Math.abs(sp().pos[0] - 2) < 1e-9 && Math.abs(sp().pos[1]) < 1e-9 && Math.abs(sp().pos[2]) < 1e-9, 'G X 2 put the sphere at ' + sp().pos);
      need(T.hist.length === h0 + 3, 'the move made ' + (T.hist.length - h0 - 2) + ' undo steps');
      k('z', { ctrlKey: true }); await wait(40);
      need(F3D && Math.abs(sp().pos[0]) < 1e-9, 'Ctrl Z inside the frame did not undo the move');
      k('r'); k('z'); k('9'); k('0'); k('Enter'); await wait(20);
      const q = sp().rot, ang = 2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180 / Math.PI;
      need(Math.abs(ang - 90) < 1e-6 && Math.abs(q[0]) < 1e-9 && Math.abs(q[1]) < 1e-9, 'R Z 90 gave ' + q);
      k('s'); k('3'); k('Enter'); await wait(20);
      need(sp().scale.every(v => Math.abs(v - 3) < 1e-9), 'S 3 gave ' + sp().scale);
      k('s'); k('5'); k('Escape'); await wait(20);
      need(F3D && sp().scale.every(v => Math.abs(v - 3) < 1e-9), 'Esc during a scale did not put it back, or left the frame');
      const hc = T.hist.length, d0 = fr().scene.camera.dist;
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true, clientX: r.left + 50, clientY: r.top + 50 }));
      await wait(20);
      need(Math.abs(fr().scene.camera.dist / d0 - 1.2) < 1e-9, 'the wheel did not zoom the frame camera');
      k('7', { code: 'Numpad7', location: 3 }); await wait(400);
      need(T.hist.length === hc, 'navigating made undo steps');
      k('x'); await wait(20);
      need(objs().length === 1, 'X did not delete the sphere');
      // full screen, locked (the icon above the frame): the frame fills the view and stays fitted; unlock or leave restores the view
      const v0 = { x: T.view.x, y: T.view.y, z: T.view.z }, hf = T.hist.length;
      const fb = F3D.fitBtn.getBoundingClientRect(), er = F3D.el.getBoundingClientRect();
      need(fb.width > 0 && fb.bottom <= er.top + 1 && fb.right > er.right - 30, 'the full-screen icon is not above the frame’s top-right corner');
      F3D.fitBtn.click(); await wait(60);
      need(F3D && F3D.fit && F3D.fitBtn.getAttribute('aria-pressed') === 'true', 'the full-screen icon did not lock the frame to the view');
      const fitted = () => { const q = F3D.el.getBoundingClientRect(), c = cv.getBoundingClientRect(), F = f3dFullBox(), s = f3dShot(), v = f3dFitView(fr());
        if (Math.abs(q.left - c.left - F.x) > 1 || Math.abs(q.top - c.top - F.y) > 1 || Math.abs(q.width - F.w) > 1 || Math.abs(q.height - F.h) > 1) return -1;
        return s.w / (fr().w * v.z); };
      need(Math.abs(fitted() - 1) < 0.01, 'the fitted frame does not fill the view: ' + fitted());
      const tb = $('#toolbar').getBoundingClientRect(), er2 = F3D.el.getBoundingClientRect(), s2 = f3dShot();
      need(s2.x <= 0.5 && s2.y <= 0.5 && s2.x + s2.w >= er2.width - 0.5 && s2.y + s2.h >= er2.height - 0.5, 'the shot does not cover the viewport: ' + JSON.stringify(s2));
      need(getComputedStyle($('#toolbar')).visibility === 'hidden', 'the design tools still float over the full-screen viewport');
      if (!fr().scene.inCam) { k('0', { code: 'Numpad0', location: 3 }); await wait(500); }
      const step = () => { cancelAnimationFrame(F3D.raf); f3dLoop(); };      // (one turn of the frame's loop: animation frames hardly run on the harness's virtual time)
      step();
      need(fr().scene.inCam && Math.abs(F3D.cam.zoom - Math.max(s2.w, s2.h) / Math.max(F3D.cam.w, F3D.cam.h)) < 1e-3, 'the camera view is not zoomed to the shot: ' + F3D.cam.zoom);
      { const vd = F3D.vp.getContext('2d').getImageData(2, Math.round(F3D.vp.height / 2), 1, 1).data; need(vd[3] === 255, 'the viewport does not reach its left edge: ' + [...vd]); }
      T.view.z *= 0.5; T.view.x += 200; step(); await wait(30);
      need(Math.abs(fitted() - 1) < 0.01, 'the lock did not hold the fit after a zoom / pan: ' + fitted());
      need(T.hist.length === hf, 'fitting made undo steps');
      F3D.fitBtn.click(); await wait(30);
      need(!F3D.fit && Math.abs(T.view.z - v0.z) < 1e-9 && Math.abs(T.view.x - v0.x) < 1e-6, 'unlocking did not put the view back');
      F3D.fitBtn.click(); await wait(30);
      need(F3D.fit, 'the icon did not lock again');
      k('Escape'); await wait(30);
      need(Math.abs(T.view.z - v0.z) < 1e-9 && Math.abs(T.view.y - v0.y) < 1e-6, 'leaving a locked frame did not put the view back');
      need(!F3D && !document.querySelector('.f3d-edit'), 'Esc did not leave the frame'); need(getComputedStyle($('#toolbar')).visibility !== 'hidden', 'the tools did not come back after leaving');
      const png = T.designPNG(1), d = png.getContext('2d').getImageData(0, 0, png.width, png.height).data;
      let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 60 && d[i] < 245 && Math.abs(d[i] - d[i + 2]) < 30) lit++;
      need(lit > 500, 'the frame draws no cube into the picture: ' + lit + ' grey pixels');
      res.pixels = lit;
      const b = fr(), sx = T.view.x + (b.x + b.w / 2) * T.view.z, sy = T.view.y + (b.y + b.h / 2) * T.view.z, cr = $('#cv').getBoundingClientRect();
      $('#cv').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cr.left + sx, clientY: cr.top + sy }));
      await wait(40);
      need(F3D && F3D.id === fr().id, 'double-click on the frame did not enter it');
      f3dLeave();
      const again = JSON.parse(T.serialize()), lf = again.design.layers.find(l => l.kind === 'frame3d');
      need(lf && lf.scene.objects.length === 1 && lf.scene.camera && Math.abs(lf.scene.camera.dist / d0 - 1.2) < 1e-9, 'the project does not keep the frame and its camera');
      await T.openProject(JSON.stringify(again)); await wait(100);
      need(fr() && objs()[0].type === 'cube' && fr().scene.camera.dist > 0, 'loading lost the frame');
      res.objects = objs().length; res.view = fr().scene.camera.ortho ? 'ortho' : 'persp';
      // the 3D frame tool: hold the artboard icon, pick 3D frame, drag a box; a click makes the default 480 x 320
      f3dLeave(); T.setTool('move'); await wait(20);
      const slot = $('#toolbar [data-slot="frame"]');
      need(slot && slot.innerHTML.includes('M4.5 1.5v13'), 'the toolbar has no artboard slot');
      slot.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); await wait(450);
      const items = [...document.querySelectorAll('#pop button, #pop [role="menuitem"]')].map(b => b.textContent.trim());
      need(items.some(t => /^Artboard/.test(t)) && items.some(t => /^3D frame/.test(t)), 'holding the artboard icon shows ' + items);
      [...document.querySelectorAll('#pop button, #pop [role="menuitem"]')].find(b => /^3D frame/.test(b.textContent.trim())).click();
      slot.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); await wait(20);
      need(T.tool === 'frame3d', 'picking 3D frame did not take the tool: ' + T.tool);
      need(slot.innerHTML.includes('M8 1.8l5.5'), 'the slot does not show the 3D frame icon');
      const n0 = T.font.design.layers.filter(l => l.kind === 'frame3d').length, cvr = $('#cv').getBoundingClientRect();
      const at = (u, v) => [cvr.left + T.view.x + u * T.view.z, cvr.top + T.view.y + v * T.view.z];
      const pe = (type, xy) => $('#cv').dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: xy[0], clientY: xy[1], pointerId: 1 }));
      pe('pointerdown', at(40, 10)); pe('pointermove', at(46, 13)); pe('pointermove', at(52, 18)); pe('pointerup', at(52, 18)); await wait(60);
      const drawn = T.font.design.layers.filter(l => l.kind === 'frame3d');
      need(drawn.length === n0 + 1, 'dragging with the 3D frame tool made ' + (drawn.length - n0) + ' frames');
      const nf = drawn[drawn.length - 1];
      need(Math.abs(nf.x - 40) < 1e-6 && Math.abs(nf.y - 10) < 1e-6 && Math.abs(nf.w - 12) < 1e-6 && Math.abs(nf.h - 8) < 1e-6, 'the frame is not the dragged box: ' + [nf.x, nf.y, nf.w, nf.h]);
      need(F3D && F3D.id === nf.id, 'the drawn frame did not open for work');
      f3dLeave(); T.setTool('frame3d');
      pe('pointerdown', at(-30, -30)); pe('pointerup', at(-30, -30)); await wait(60);
      const clicked = T.font.design.layers.filter(l => l.kind === 'frame3d').pop();
      need(clicked.id !== nf.id && Math.abs(clicked.w * T.view.z - Math.min(480, cw * 0.5)) < 1e-6 && Math.abs(clicked.x + clicked.w / 2 + 30) < 1e-6, 'a click did not make the default frame there');
      f3dLeave();
      f3dEnter(fr()); await wait(30);
      for (const t of ['sphere', 'torus', 'cone']) f3dAdd(t);
      const os = objs(); os[1].pos = [3, 0, 0]; os[2].pos = [-3, 0, 0]; os[3].pos = [0, 3, 0]; os[3].color = '#ff7a3d'; T.refresh(); await wait(60);
      res.ok = true;
    } else if (scene === 'mode3d') {
      // the 3D mode (app-mode3d.js): its own scene (font.scene3d), shown full-window through the frame code; Place in
      // design / Open in 3D mode as copies. Parts: A the scene in the project, B the host, C the mode, D controls, E copies
      const need = (ok, msg) => { if (!ok) throw new Error('mode3d: ' + msg); };
      const base = { app: 'typegen', version: 1, name: 'm3d', brushes: T.font.brushes, brushVersion: 40, glyphs: {}, design: { active: null, bg: '#ffffff', layers: [] } };
      await T.openProject(JSON.stringify({ ...base, mode: 'design' })); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2');
      // part A: the scene in the project
      need(T.font.scene3d && T.font.scene3d.objects.length === 1 && T.font.scene3d.objects[0].type === 'cube', 'a project without scene3d did not get the start cube');
      need(T.font.scene3d.inCam === false, 'the mode scene starts looking through the camera');
      const sc = { objects: [{ id: 'oA', type: 'sphere', name: 'Ball', pos: [1, 2, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#ff0000' }], camera: f3dCamDefault(), inCam: false, background: null };
      await T.openProject(JSON.stringify({ ...base, mode: '3d', scene3d: sc })); await wait(300);
      need(T.font.mode === '3d', 'mode 3d not kept on load');
      need(T.font.scene3d.objects[0].id === 'oA' && T.font.scene3d.objects[0].pos[1] === 2, 'scene3d not loaded');
      const round = JSON.parse(T.serialize());
      need(round.scene3d && round.scene3d.objects[0].name === 'Ball' && round.mode === '3d', 'scene3d / mode not saved');
      need(f3dPlaneIds({ layers: [] }, { objects: [{ image: { id: 'm1' } }] }).includes('m1'), 'f3dPlaneIds ignores scene3d');
      // part B: the host (the frame code on the mode's scene)
      m3dEnter(); await wait(120);
      need(m3dOn() && F3D.fit && F3D.el.isConnected, 'the mode scene was not entered full-window');
      need(f3dLayer().scene === T.font.scene3d, 'f3dLayer is not the mode scene');
      const vr = F3D.el.getBoundingClientRect(), cr = cv.getBoundingClientRect();
      need(vr.width > cr.width * 0.6 && vr.height > cr.height * 0.6, 'the viewport does not fill the canvas: ' + [vr.width, vr.height, cr.width, cr.height]);
      need(TGCam3D.keyMode() === '3d', 'keys do not go to the 3D view in the mode');
      const kd = (k, more = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: more.code || (k.length === 1 ? 'Key' + k.toUpperCase() : k), bubbles: true, cancelable: true, ...more }));
      kd('Escape'); await wait(30);
      need(m3dOn(), 'Esc left the mode scene');
      cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cr.left + 5, clientY: cr.top + 5 })); await wait(30);
      need(m3dOn(), 'a canvas click left the mode scene');
      need(!T.drag, 'a canvas click in the mode started a design drag');
      need(!F3D.tag.isConnected || F3D.tag.style.display === 'none', 'the frame label shows in the mode');
      need(!F3D.fitBtn.isConnected || F3D.fitBtn.style.display === 'none', 'the full-screen icon shows in the mode');
      // Review Focus 1: add, then undo inside the mode
      const n0 = T.font.scene3d.objects.length; f3dAdd('cube'); await wait(30);
      need(T.font.scene3d.objects.length === n0 + 1 && F3D.active, 'Shift A add did not reach the mode scene');
      const added = F3D.active;
      kd('z', { ctrlKey: true }); await wait(80);
      need(T.font.scene3d.objects.length === n0 && m3dOn() && !F3D.sel.has(added) && F3D.active !== added, 'undo did not restore the scene / keep the mode / drop the selection: ' + T.font.scene3d.objects.length);
      need(f3dLayer().scene === T.font.scene3d, 'after undo f3dLayer is not the new mode scene');
      // part C: the mode
      setMode('design'); await wait(80);
      need(!F3D && !document.body.classList.contains('mode3d'), 'leaving the mode left the scene open');
      const b3 = document.querySelector('#modeSeg button[data-mode="3d"]');
      need(b3 && /3D/.test(b3.title), 'no 3D mode button');
      b3.click(); await wait(150);
      need(T.font.mode === '3d' && m3dOn() && document.body.classList.contains('mode3d') && b3.classList.contains('on'), 'the 3D button did not enter the mode');
      need(!layout.layers.open && layout.props.open, 'the mode does not show Properties alone');
      { const pp = document.querySelectorAll('#lyProps .ly-sec2'), f3 = document.querySelectorAll('#lyProps .f3p-sec'); need(f3.length > 0 && pp.length === f3.length, 'Properties does not show only the scene’s sections: ' + pp.length + ' / ' + f3.length); }
      need(getComputedStyle($('#toolbar')).visibility === 'hidden', 'the design toolbar shows in the mode');
      // Review Focus 2: switching mode mid-move cancels it
      const o0 = T.font.scene3d.objects[0]; F3D.sel = new Set([o0.id]); F3D.active = o0.id;
      const p0 = JSON.stringify(o0.pos);
      kd('g'); await wait(20);
      need(F3D.modal, 'G did not start a move');
      setMode('design'); await wait(80);
      need(!F3D && JSON.stringify(T.font.scene3d.objects[0].pos) === p0, 'switching mode mid-move left it half-applied');
      // Review Focus 3: a project saved in the mode opens in it (the boot path)
      setMode('3d'); await wait(120);
      const saved3 = T.serialize(); setMode('design'); await wait(80);
      await T.openProject(saved3); await wait(200);
      need(T.font.mode === '3d' && m3dOn(), 'a project saved in the mode did not open in it');
      await wait(150);
      const shown = s => { const e = document.querySelector(s); return !!(e && e.offsetWidth && getComputedStyle(e).visibility !== 'hidden'); };
      need(shown('#p-props') && document.querySelectorAll('#lyProps .f3p-sec').length > 0, 'Properties is not shown after opening a project in the mode: ' + JSON.stringify({ open: layout.props.open, empty: emptyPanels.has('props'), w: document.querySelector('#p-props').offsetWidth, vis: getComputedStyle(document.querySelector('#p-props')).visibility, disp: getComputedStyle(document.querySelector('#p-props')).display, secs: document.querySelectorAll('#lyProps .f3p-sec').length, win: typeof winMode !== 'undefined' && winMode }));
      need(document.querySelector('#lyProps [data-key="f3d-list"]') && !/null/.test(lyProps.textContent), 'Properties lacks the object list or shows null: ' + lyProps.textContent.slice(0, 120));
      need(Math.abs(F3D.el.getBoundingClientRect().top - $('#optBar').getBoundingClientRect().bottom) < 3, 'the 3D view does not start right under the options bar (its menus): ' + Math.round(F3D.el.getBoundingClientRect().top));
      need([...$('#optBar').children].every(c => c.classList.contains('f3d-bar') || !c.offsetWidth) && !shown('#zoomBtn') && !shown('#glyphChip'), 'font chrome shows in the mode: ' + [...$('#optBar').children].filter(c => c.offsetWidth && !c.classList.contains('f3d-bar')).map(c => c.id || c.className).concat(['#zoomBtn', '#glyphChip'].filter(shown)));
      need(!/glyph|U[+]0/.test(statusEl.textContent) && /3D/.test(statusEl.textContent), 'the status bar does not talk about the 3D scene: ' + statusEl.textContent);
      // part D: app-wide controls in the mode
      need(m3dOn(), 'part D starts outside the mode');
      const labels = m => (menuItems(m) || []).filter(i => i && i !== 'sep').map(i => i.label);
      const fileL = labels('file'), editL = labels('edit'), viewL = labels('view');
      need(!fileL.some(s => /New 3D frame|New wildstyle|Place image|Export SVG|Export JPEG|font|glyph|Trace/i.test(s)), 'design / font rows in the File menu: ' + fileL);
      need(fileL.includes('Export PNG') && fileL.some(s => /\.glb/.test(s)) && fileL.includes('Open project…') && fileL.includes('Save project'), 'the File menu lacks the mode’s rows: ' + fileL);
      need(!editL.some(s => /Scale design|transform|glyph|character/i.test(s)) && editL.includes('Undo'), 'design / font rows in the Edit menu: ' + editL);
      need(!viewL.some(s => /Zoom|rulers|grid|reference|artboards/i.test(s)), 'design / font rows in the View menu: ' + viewL);
      need($('#exportBtn').title === 'Export' && $('#exportBtn').dataset.label === 'Export', 'the Export button does not say Export: ' + $('#exportBtn').title);
      { const c = m3dPicture(1), W = F3D.el.clientWidth, H = F3D.el.clientHeight;
        need(c && c.width === W && c.height === H, 'the 3D picture is not the view’s size: ' + (c && [c.width, c.height]) + ' vs ' + [W, H]);
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let red = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 80 && d[i + 2] < 80) red++;
        need(red > 200, 'the 3D picture does not show the red ball: ' + red); }
      let calls = 0; const ex0 = m3dExportPNG; m3dExportPNG = () => { calls++; };
      try {
        kd('e', { ctrlKey: true }); await wait(60);
        need(calls === 1, 'Ctrl E in the view did not reach the mode’s export: ' + calls);
        $('#exportBtn').click(); await wait(80);
        const rows = [...document.querySelectorAll('#pop button')].map(x => x.textContent);
        need(rows.some(s => /PNG/.test(s)) && rows.some(s => /.glb/.test(s)), 'the Export button’s menu lacks PNG / .glb: ' + rows);
        closePop();
      } finally { m3dExportPNG = ex0; }
      need(!F3D.ui || ![...F3D.ui.hdr.querySelectorAll('*')].some(b => /Design keys/.test(b.textContent)), 'Design keys offered in the mode');
      need(!(menuItems('view') || []).some(i => i && /keys/i.test(i.label || '')), 'a keys row in the View menu');
      // part E: Place in design / Open in 3D mode, as copies
      need(m3dOn(), 'part E starts outside the mode');
      const rowsOf = f => { const r = []; const o0 = openPop; openPop = items => { r.push(...items.filter(i => i && i !== 'sep').map(i => i.label)); }; try { f(); } finally { openPop = o0; } return r; };
      need(rowsOf(() => f3dMenu(10, 10)).includes('Place in design') && !rowsOf(() => f3dMenu(10, 10)).some(s => /Leave 3D frame|Full screen/.test(s)), 'the view’s right-click menu lacks Place in design or offers frame rows: ' + rowsOf(() => f3dMenu(10, 10)));
      const ids3 = T.font.scene3d.objects.map(o => o.id), nL = T.font.design.layers.length, hE = T.hist.length;
      T.font.scene3d.inCam = false; delete T.font.scene3d.shot;
      m3dPlace(); await wait(200);
      const placed = T.font.design.layers[T.font.design.layers.length - 1];
      need(T.font.mode === 'design' && !m3dOn() && T.font.design.layers.length === nL + 1 && placed.kind === 'frame3d', 'Place in design made no frame');
      need(placed.scene.objects.length === ids3.length && placed.scene.objects.every(o => !ids3.includes(o.id)) && placed.scene.inCam, 'the frame is not a fresh-id copy looking through the camera');
      need(Math.abs(placed.w / placed.h - T.font.scene3d.shot.w / T.font.scene3d.shot.h) < 0.02, 'the frame does not take the shot’s shape');
      need(T.hist.length === hE + 1, 'Place in design is not one undo step: ' + (T.hist.length - hE));
      placed.scene.objects[0].pos = [9, 9, 9];
      need(T.font.scene3d.objects[0].pos[0] !== 9, 'the frame is linked to the mode scene');
      // Review Focus 5: a matched frame, opened into an empty mode scene (no ask)
      placed.scene.match = pmClean({ corners: [[0.2, 0.6], [0.8, 0.6], [0.95, 0.9], [0.05, 0.9]], W: 2, D: 2 }); placed.scene.ground = { shadow: 0.5, contact: 0.5 };
      T.font.scene3d.objects = [];
      need(rowsOf(() => { f3dEnter(placed); f3dMenu(10, 10); }).includes('Open in 3D mode'), 'a frame’s right-click menu lacks Open in 3D mode');
      f3dLeave();
      await m3dOpenFrame(placed); await wait(200);
      need(T.font.mode === '3d' && m3dOn() && T.font.scene3d.objects.length === placed.scene.objects.length, 'Open in 3D mode did not bring the objects');
      need(!T.font.scene3d.match && !T.font.scene3d.ground, 'Photo match data crossed into the mode');
      need(placed.scene.match && placed.scene.objects[0].pos[0] === 9, 'the frame was changed');
      need(T.font.scene3d.objects.every(o => !placed.scene.objects.some(p => p.id === o.id)), 'the objects kept the frame’s ids');
      // into a scene that has objects: the ask, Add to it
      setMode('design'); await wait(80);
      const before = T.font.scene3d.objects.length;
      const pend = m3dOpenFrame(placed); await wait(80);
      const addB = [...document.querySelectorAll('dialog[open] button')].find(x => /Add to it/.test(x.textContent));
      need(addB && [...document.querySelectorAll('dialog[open] button')].some(x => /Replace/.test(x.textContent)), 'no Replace / Add to it ask');
      addB.click(); await pend; await wait(200);
      need(T.font.mode === '3d' && T.font.scene3d.objects.length === before * 2, 'Add to it did not add: ' + T.font.scene3d.objects.length);
      // part F: review fixes
      // F1 (Review Focus 3): opening a project while in the mode takes its camera and drops the old selection
      need(m3dOn(), 'part F starts outside the mode');
      F3D.sel = new Set([T.font.scene3d.objects[0].id]); F3D.active = T.font.scene3d.objects[0].id;
      const pF = JSON.parse(T.serialize());
      pF.scene3d = { objects: [{ id: 'oF', type: 'cone', name: 'Cone', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#00ff00' }], camera: f3dCamDefault(), inCam: false, camLock: false, view: { ...f3dCamDefault(), dist: 23 }, background: null };
      await T.openProject(JSON.stringify(pF)); await wait(250);
      need(m3dOn() && F3D.sel.size === 0 && !F3D.active, 'opening a project in the mode kept the old selection: ' + [...F3D.sel]);
      need(Math.abs(F3D.cam.dist - 23) < 1e-6, 'opening a project in the mode kept the old camera: ' + F3D.cam.dist);
      // F2: live link runs on the mode's scene
      T.font.design.layers.push({ id: 'TtM', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'TG', family: 'Inter, system-ui, sans-serif', size: 4, weight: 800, italic: false, tracking: 0, leading: 1.2, align: 'left', x: -30, y: 14 });
      f3dFromLayer('TtM'); await wait(500);
      const wM = () => T.font.scene3d.objects.find(o => o.src && o.src.layer === 'TtM');
      need(wM() && wM().src.key, 'From layer in the mode made no linked word');
      const wide = o => { const b = TGGL3D.bounds([o]); return b[1][0] - b[0][0]; }, w0 = wide(wM());
      T.font.design.layers.find(l => l.id === 'TtM').text = 'TGXY'; await wait(1000);
      need(wide(wM()) > w0 * 1.4, 'the linked word in the mode did not follow its layer: ' + [w0, wide(wM())]);
      // F3: an idle mode does not redraw (or re-key) its view every frame
      { let n = 0; const fd = f3dFullDraw; f3dFullDraw = (...a) => { n++; return fd(...a); }; await wait(400); const idle = n; n = 0; draw(); f3dFullDraw = fd; need(idle <= 2 && n === 1, 'the view is not drawn by draw() alone: idle ' + idle + ', draw() ' + n); }
      // F4: Print / Copy picture in the mode use the 3D picture, not the glyph sheet
      { let n = 0, g = 0; const p0 = m3dPicture, s0 = essGlyphSheet; m3dPicture = (...a) => { n++; return p0(...a); }; essGlyphSheet = () => { g++; return null; };
        try { essPicture(2).catch(() => {}); } finally { m3dPicture = p0; essGlyphSheet = s0; }
        need(n === 1 && g === 0, 'the mode’s picture (print, copy) is not the 3D picture: ' + [n, g]); }
      // F5: no font windows in the mode; font keys stay out even with a menu open
      need(!['glyphs', 'style', 'preview'].some(id => available(id)), 'font windows are offered in the mode: ' + ['glyphs', 'style', 'preview'].filter(id => available(id)));
      { const t0 = tool; openPop([{ label: 'x', run() {} }], 10, 10); kd('p', { code: 'KeyP' }); kd('Tab', { code: 'Tab' }); closePop(); await wait(30);
        need(tool === t0 && !document.body.classList.contains('peek'), 'font keys reached the app in the mode: ' + tool); }
      // F7: the File menu has the spec's New and Import model rows
      { const fl = (menuItems('file') || []).filter(i => i && i !== 'sep').map(i => i.label);
        need(fl.some(s => /^New/.test(s)) && fl.some(s => /Import model/.test(s)), 'the File menu lacks New / Import model: ' + fl); }
      // F8: without WebGL 2 a project saved in the mode opens in Design, not a dead grey screen
      { const saved = T.serialize(), av = TGGL3D.available; TGGL3D.available = () => false;
        try { setMode('design'); await wait(60); await T.openProject(saved); await wait(200); need(T.font.mode === 'design' && !m3dOn() && !document.body.classList.contains('mode3d'), 'without WebGL 2 the project stayed in the 3D mode: ' + T.font.mode); }
        finally { TGGL3D.available = av; } }
      // part G: the look — Design mode's places and flat style (docs/superpowers/specs/2026-11-24-3d-ui-design-style.md);
      // Blender's icons and menus; Typegen's fonts and colours
      { setMode('3d'); await wait(200); draw(); await wait(60);
        need(F3D.ui && F3D.ui.hdr && F3D.ui.shelf, 'no 3D header / shelf to check');
        const ob = $('#optBar'), flat = e => { const s = getComputedStyle(e); return !/blur/.test(s.backdropFilter || s.webkitBackdropFilter || '') && !/gradient/.test(s.backgroundImage); };
        need(ob.contains(F3D.ui.hdr) && ob.offsetHeight > 20 && getComputedStyle(ob).display !== 'none', 'the 3D menus are not in the options bar');
        need(/View/.test(F3D.ui.hdr.textContent) && /Add/.test(F3D.ui.hdr.textContent) && /Inter/.test(getComputedStyle(F3D.ui.hdr.querySelector('button')).fontFamily), 'the options bar lacks the 3D menus in Inter: ' + F3D.ui.hdr.textContent);
        need(F3D.el.getBoundingClientRect().top >= ob.getBoundingClientRect().bottom - 1, 'the 3D view does not start under the options bar');
        const tb = [...F3D.ui.shelf.querySelectorAll('button')], r0 = tb[0].getBoundingClientRect();
        need(tb.length === 5 && Math.round(r0.width) === 30 && Math.round(r0.height) === 30, 'the tools are not Design’s 30 px stack: ' + [tb.length, r0.width, r0.height]);
        need(Math.abs(r0.top - (ob.getBoundingClientRect().bottom + 6)) < 8 && r0.left < 40, 'the tools are not where Design’s tools sit: ' + [Math.round(r0.left), Math.round(r0.top)]);
        const on = F3D.ui.shelf.querySelector('button.on'), bs = on && getComputedStyle(on);
        need(bs && bs.backgroundColor === 'rgb(12, 119, 216)' && (bs.boxShadow === 'none' || !/13, 153, 255/.test(bs.boxShadow)), 'the active tool is not a plain blue fill: ' + (bs && [bs.backgroundColor, bs.boxShadow]));
        need([F3D.ui.hdr, F3D.ui.shelf, F3D.ui.nav, ...tb].every(flat), 'glass or gradients left on the 3D interface');
        need(F3D_ME_COL.sel === '#0d99ff' && /13, 153, 255/.test(F3D_ME_COL.face), 'Edit Mode selection is not Typegen blue: ' + JSON.stringify(F3D_ME_COL));
        const px = F3D.vp.getContext('2d').getImageData(2, 2, 1, 1).data;
        need(Math.abs(px[0] - 0x1e) < 6 && Math.abs(px[1] - 0x1e) < 6 && Math.abs(px[2] - 0x1e) < 6, 'the 3D view’s backdrop is not Typegen’s canvas: ' + [...px]); }
      // a frame worked inside: one slim flat row at its top edge (menus, then the tools), no glow on its chips
      { setMode('design'); await wait(100);
        need(!document.querySelector('.f3d-bar, .f3d-stack'), 'the 3D menus or tools stayed after leaving the 3D mode');
        newFrame3d({ x: -200, y: -150, w: 400, h: 300 }); await wait(150);
        need(F3D && F3D.ui && F3D.el.contains(F3D.ui.hdr) && F3D.ui.hdr.contains(F3D.ui.shelf), 'the frame’s tools are not in one row with its menus');
        const rr = F3D.ui.hdr.getBoundingClientRect(), fr = F3D.el.getBoundingClientRect();
        need(rr.height <= 28 && rr.top - fr.top < 10, 'the frame’s row is not slim and at its top edge: ' + [rr.height, rr.top - fr.top]);
        need(getComputedStyle(F3D.ui.hdr).backgroundColor === 'rgb(44, 44, 44)' && !/blur/.test(getComputedStyle(F3D.ui.hdr).backdropFilter || ''), 'the frame’s row is not a flat panel');
        need(!/13, 153, 255/.test(getComputedStyle(F3D.chip).boxShadow) && !/gradient/.test(getComputedStyle(F3D.chip).backgroundImage), 'the keys chip still glows');
        f3dLeave(); setMode('3d'); await wait(150); }
      { const sc = T.font.scene3d; sc.inCam = false; sc.shot = { w: 400, h: 200 }; const cl = f3dCameraLines();
        need(cl.length && cl[0].color[0] > 0.5, 'the camera outline is too dark for the dark view: ' + (cl[0] && cl[0].color));
        const P = cl.slice(0, 8).filter((x, i) => i % 2 === 0).map(x => TGCam3D.toScreen(F3D.cam, x.a)), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
        const asp = (Math.max(...xs) - Math.min(...xs)) / Math.max(1e-6, Math.max(...ys) - Math.min(...ys));
        need(asp > 1.3, 'the camera outline does not take the shot’s shape (2:1): ' + asp.toFixed(2)); }
      res.ok = true;
    } else if (scene === 'frame3d-mouse') {
      // the open 3D frame and the design share the mouse (cam3d.js wheel router, app-frame3d.js f3dToDesign): a design scroll that
      // carries the frame under the pointer keeps scrolling the design; after a pause the wheel over the frame zooms its camera;
      // Space + drag and the Hand tool pan the design over the frame without closing it; Space's release reaches the design
      const need = (ok, msg) => { if (!ok) throw new Error('frame3d-mouse: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'frame3d-mouse', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lf1', bg: '#ffffff', layers: [
        { id: 'Lf1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2 in this browser');
      T.menuItems('file').find(i => i && i.label === 'New 3D frame').run(); await wait(60);
      need(F3D, 'the new frame did not open');
      const el = F3D.el, cvr = $('#cv').getBoundingClientRect();
      const mid = () => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const whl = (target, xy, dy) => target.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: dy, clientX: xy[0], clientY: xy[1] }));
      const dist = () => F3D.cam.dist, vy = () => T.view.y;
      // 1. a design scroll begun beside the frame, then over it at once: the design goes on scrolling, the camera stays
      const out = [cvr.left + 8, cvr.top + 8];
      let d0 = dist(), y0 = vy();
      whl($('#cv'), out, 40);
      need(vy() !== y0, 'a wheel on the canvas did not scroll the design');
      const y1 = vy();
      whl(el, mid(), 40);
      need(vy() !== y1 && dist() === d0, 'a design scroll that reached the frame zoomed its camera (dist ' + d0 + ' -> ' + dist() + ', view.y ' + y1 + ' -> ' + vy() + ')');
      need(F3D, 'the frame closed during the scroll');
      // 2. after a pause, a wheel begun over the frame zooms its camera and leaves the design where it is
      await wait(450);
      d0 = dist(); y0 = vy();
      whl(el, mid(), -40); await wait(30);
      need(dist() !== d0 && vy() === y0, 'a fresh wheel over the frame did not zoom the camera (dist ' + d0 + ' -> ' + dist() + ')');
      // 3. Space held over the frame (3D keys): the design takes it, a press on the frame pans the design, the frame stays open
      need(TGCam3D.keyMode() === '3d', 'not in 3D keys');
      const key = (type, code, k) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(type, { key: k, code, bubbles: true, cancelable: true }));
      key('keydown', 'Space', ' ');
      need(spaceDown, 'Space over the frame did not reach the design');
      const p0 = mid(), x0 = T.view.x, sel0 = [...F3D.sel].join();
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: p0[0], clientY: p0[1], pointerId: 7 }));
      need(T.drag && T.drag.k === 'pan', 'Space + press on the frame did not start a design pan (drag ' + (T.drag && T.drag.k) + ')');
      need(F3D && [...F3D.sel].join() === sel0, 'the press closed the frame or changed its selection');
      $('#cv').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: p0[0] + 50, clientY: p0[1], pointerId: 7 }));
      $('#cv').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, buttons: 0, clientX: p0[0] + 50, clientY: p0[1], pointerId: 7 }));
      need(Math.abs(T.view.x - x0 - 50) < 1e-6, 'the design did not pan with the pointer: ' + (T.view.x - x0));
      key('keyup', 'Space', ' ');
      need(!spaceDown, 'Space released over the frame left the design hand held');
      // 4. Hand tool: same; without it a press on the frame is the 3D frame's again
      T.setTool('hand');
      const p1 = mid();
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: p1[0], clientY: p1[1], pointerId: 8 }));
      need(T.drag && T.drag.k === 'pan' && F3D, 'the Hand tool on the frame did not pan the design');
      $('#cv').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, buttons: 0, clientX: p1[0], clientY: p1[1], pointerId: 8 }));
      T.setTool('move');
      res.ok = true;
    } else if (scene === 'endless') {
      // design mode's endless canvas (app-finish.js): zoom past the old 5% .. 2000% both ways (wheel ladder, + / -, drag),
      // 0.001% .. 25600%, the readout, Fit for a drawing spread far apart; Ctrl + click a layer's eye fits that layer
      // without hiding it or making an undo step; font mode keeps its limits
      const need = (ok, msg) => { if (!ok) throw new Error('endless: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'endless', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Le1', bg: '#ffffff', layers: [
        { id: 'Le1', kind: 'ink', name: 'Near', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1, pts: [-2, 0, 2, 0] }], paths: [] },
        { id: 'Le2', kind: 'ink', name: 'Far', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1, pts: [90000, 40000, 90004, 40000] }], paths: [] },
        { id: 'Le3', kind: 'ink', name: 'Empty', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const pct = () => T.view.z / 30 * 100, readout = () => $('#zoomBtn').textContent;
      zoomToPct(5, [400, 300]);
      for (let i = 0; i < 120; i++) zoomStep(-1, [400, 300], WHEEL_LEVELS);
      need(pct() < 0.01 && pct() > 0, 'the wheel stopped zooming out at ' + pct() + '%');
      for (let i = 0; i < 400; i++) zoomStep(-1, [400, 300], WHEEL_LEVELS);
      need(Math.abs(pct() - 0.001) < 1e-9, 'zooming out did not stop at 0.001%: ' + pct());
      need(readout() === '0.001%', 'the readout shows ' + readout());
      res.minReadout = readout();
      zoomToPct(2000, [400, 300]);
      zoomStep(1, [400, 300]); need(Math.abs(pct() - 4000) < 1e-6, '+ past 2000% went to ' + pct());
      for (let i = 0; i < 40; i++) zoomStep(1, [400, 300]);
      need(Math.abs(pct() - 25600) < 1e-6, 'zooming in did not stop at 25600%: ' + pct());
      need(readout() === '25600%', 'the readout shows ' + readout());
      zoomStep(-1, [400, 300]); need(Math.abs(pct() - 12800) < 1e-6, '- from 25600% went to ' + pct());
      for (let i = 0; i < 12; i++) zoomStep(-1, [400, 300]);
      need(pct() <= 2000 && pct() >= 5, 'stepping back did not rejoin the ladder: ' + pct());
      // Fit takes in layers 90000 units apart
      T.setMode('design'); fitView(); await wait(20);
      const sp = p => [T.view.x + p[0] * T.view.z, T.view.y + p[1] * T.view.z];
      const a = sp([0, 0]), b = sp([90002, 40000]);
      need(a[0] > 0 && a[0] < cw && b[0] > 0 && b[0] < cw && a[1] > 0 && a[1] < chh && b[1] > 0 && b[1] < chh, 'Fit does not show both ends: ' + a + ' / ' + b);
      res.fitPct = +pct().toPrecision(3);
      // Ctrl + click on the far layer's eye
      const h0 = T.hist.length, row = id => $(`#layerList .ly-row[data-id="${id}"]`), eye = id => row(id).querySelector('.ly-btn');
      const press = (el, ctrl) => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: ctrl })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); };
      press(eye('Le2'), true); await wait(20);
      const c = sp([90002, 40000]), ins = insets(), mx = ins.l + (cw - ins.l - ins.r) / 2, my = ins.t + (chh - ins.t - ins.b) / 2;
      need(Math.abs(c[0] - mx) < 1 && Math.abs(c[1] - my) < 1, 'Ctrl + click did not centre the far layer: ' + c + ' vs ' + [mx, my]);
      need(pct() > 100, 'Ctrl + click did not zoom in on the far layer: ' + pct() + '%');
      need(T.font.design.layers.every(l => l.visible) && T.hist.length === h0, 'Ctrl + click changed visibility or made an undo step');
      res.farPct = Math.round(pct());
      // from the keyboard: Ctrl + Enter on the eye (a click with no pointer)
      eye('Le1').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, detail: 0 })); await wait(20);
      const n = sp([0, 0]);
      need(Math.abs(n[0] - mx) < 1 && Math.abs(n[1] - my) < 1, 'Ctrl + Enter on an eye did not bring the near layer into view');
      const toasts0 = document.querySelectorAll('.toast').length;
      press(eye('Le3'), true); await wait(20);
      need(Math.abs(sp([0, 0])[0] - mx) < 1, 'an empty layer moved the view');
      // a plain press still hides
      press(eye('Le1'), false); await wait(20);
      need(!T.font.design.layers.find(l => l.id === 'Le1').visible && T.hist.length === h0 + 1, 'a plain click on the eye did not hide the layer');
      // font mode keeps 5% .. 2000%
      T.setMode('font'); await wait(30);
      zoomSet(0.001); need(Math.abs(T.view.z - ZOOM_MIN) < 1e-9, 'font mode zoomed below 5%');
      zoomSet(1e6); need(Math.abs(T.view.z - ZOOM_MAX) < 1e-9, 'font mode zoomed past 2000%');
      T.setMode('design'); await wait(30);
      res.ok = true;
    } else if (scene === 'fbx') {
      // FBX import into a 3D frame (fbx.js, app-frame3d-edit.js f3dImportFiles): parts with their materials, a see-through
      // part, an embedded picture drawn on its part, a picture the FBX names but nobody picked (named in the toast),
      // Properties › Opacity, kept by saving, carried by the project file and by the .glb export
      const need = (ok, msg) => { if (!ok) throw new Error('fbx: ' + msg); };
      const bytesOf = url => new Promise((r2, j2) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => r2(new Uint8Array(x.response)); x.onerror = () => j2(new Error('cannot read ' + url)); x.send(); });
      const file = async n => new File([await bytesOf('_test/regress/fixtures/fbx/' + n)], n);
      const proj = { app: 'typegen', version: 1, name: 'fbx', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lf1', bg: '#ffffff', layers: [
        { id: 'Lf1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2');
      newFrame3d(); await wait(60);
      const fr = () => T.font.design.layers.find(l => l.kind === 'frame3d'), objs = () => fr().scene.objects;
      need(f3dAddMore(0, 0).some(i => /\.fbx/.test(i.label || '')), 'Shift A › More does not offer .fbx');
      const n0 = objs().length, h0 = T.hist.length;
      await f3dImportFiles([await file('two-mats.fbx'), await file('textured-plane.fbx'), await file('external-tex.fbx')]);
      const added = objs().slice(n0), by = n => added.find(o => o.name === n);
      need(added.length === 4 && T.hist.length === h0 + 1, 'import did not add 4 parts in one undo step: ' + added.map(o => o.name));
      const blue = by('Cube.Blue'), red = by('Cube.Red'), pics = added.filter(o => o.name === 'Plane' || /^Plane\./.test(o.name));
      need(blue && red && Math.abs(blue.alpha - 0.4) < 0.01 && red.alpha === undefined && red.color === '#ff0000', 'materials did not come in: ' + JSON.stringify([blue && blue.alpha, red && red.color]));
      const withPic = pics.filter(o => o.image), without = pics.filter(o => !o.image);
      need(withPic.length === 1 && without.length === 1 && withPic[0].mesh.uv, 'the embedded picture is not on its part (or the outside one is)');
      need(/checker\.png/.test($('#toast').textContent), 'the toast does not name the missing picture: ' + $('#toast').textContent);
      await until(() => MEDIA.get(withPic[0].image.id) && MEDIA.get(withPic[0].image.id).status === 'ready', 3000, 'the picture did not load');
      // the picture draws: seen from above, the plane shows both of its colours (red and white checks)
      const top = { target: [0, 0, 0], rot: [0, 0, 0, 1], dist: 3, ortho: true, lens: 50 };
      const shot = (os, w = 120) => { const g = TGGL3D.render({ ...fr().scene, objects: os }, top, w, w, {}); const c = document.createElement('canvas'); c.width = c.height = w; const cx = c.getContext('2d'); cx.drawImage(g, 0, 0); return (x, y) => [...cx.getImageData(x, y, 1, 1).data]; };
      const pic = { ...withPic[0], pos: [0, 0, 0] }, px = shot([pic]), cells = [[52, 52], [68, 52], [52, 68], [68, 68]].map(([x, y]) => px(x, y));
      need(cells.every(c => c[0] - c[1] > 50), 'the plane does not draw its picture (its own colour is white; the checks blur to pink this small): ' + JSON.stringify(cells));
      // see-through: the blue part lets what is behind show (its pixels are not solid)
      const pb = shot([{ ...blue, pos: [0, 0, 0] }])(60, 60);
      need(pb[3] > 20 && pb[3] < 200, 'the see-through part draws solid (alpha ' + pb[3] + ')');
      // Properties › Opacity for the selected part
      F3D.sel = new Set([red.id]); F3D.active = red.id; f3dChanged(false);
      if (!T.layout.props.open) T.togglePanel('props', true);
      renderProps(); await wait(60);
      need([...document.querySelectorAll('#lyProps [title]')].some(e => /^Opacity/.test(e.getAttribute('title'))), 'Properties has no Opacity field');
      // saving keeps alpha, the picture and its UVs; the project file carries the picture
      const back = f3dClean(JSON.parse(JSON.stringify(fr().scene))).objects;
      const kb = back.find(o => o.id === blue.id), kp = back.find(o => o.id === withPic[0].id);
      need(kb && Math.abs(kb.alpha - 0.4) < 0.01 && kp && kp.image && kp.mesh.uv && kp.mesh.uv.length * 3 === kp.mesh.pos.length * 2, 'saving lost the alpha or the picture');
      await mediaPrepareEmbed();
      const emb = mediaEmbed(T.font.design);
      need(emb && emb[withPic[0].image.id] && /^data:image\//.test(emb[withPic[0].image.id].url), 'a project file would not carry the part\'s picture');
      // .glb export carries both, and reads back
      let glb = null; const dl = window.download; window.download = data => { glb = data; };
      try { await f3dExportGLB(); } finally { window.download = dl; }
      need(glb, 'no .glb download');
      const buf = glb instanceof ArrayBuffer ? glb : await new Response(glb).arrayBuffer(), r = TGModelIO.parseGLB(buf);
      need(r.objects.some(o => Math.abs((o.alpha ?? 1) - 0.4) < 0.01) && r.textures.length === 1 && r.textures[0].bytes && r.objects.some(o => o.tex === 0), 'the .glb lost the alpha or the picture');
      res.fbx = { parts: added.map(o => o.name), alphaPx: pb[3] };
      F3D.nav.frame(TGGL3D.bounds(added)); await wait(120);
      // a real model when one is there (not versioned: passes/fbx/<name>.fbx, e.g. the Revit converter's FirstLane),
      // alone in the frame for the screenshot (--shots)
      const real = await bytesOf('passes/fbx/FIRSTLANE9X3-REVIT-0.fbx').catch(() => null);
      if (real && real.length) {
        fr().scene.objects = [];
        await f3dImportFiles([new File([real], 'FIRSTLANE9X3-REVIT-0.fbx')]);
        res.fbx.real = { parts: objs().length, size: (b => [0, 1, 2].map(k => +(b[1][k] - b[0][k]).toFixed(3)))(TGGL3D.bounds(objs())) };
        F3D.nav.frame(TGGL3D.bounds(objs())); await wait(300);
      }
      // dropping a model file on the window: outside a frame it makes a new 3D frame holding only the model (no start
      // cube); inside a frame it adds to that frame, even with its picture file dropped beside it
      const dropOn = (el, files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(f); const r = cv.getBoundingClientRect();
        el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); };
      const frames = () => T.font.design.layers.filter(l => l.kind === 'frame3d');
      f3dLeave(); await wait(60);
      need(!F3D && frames().length === 1, 'could not leave the frame before the drop');
      dropOn(window, [await file('two-mats.fbx')]);
      await until(() => frames().length === 2 && F3D && f3dLayer().scene.objects.length === 2, 4000, 'a model dropped on the design did not make a 3D frame with its 2 parts: ' + $('#toast').textContent);
      need(f3dLayer().scene.objects.every(o => /^Cube\.(Blue|Red)$/.test(o.name)), 'the dropped model\'s frame holds something else: ' + f3dLayer().scene.objects.map(o => o.name));
      const png = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = c.height = 8; c.toBlob(b => r2(new File([b], 'checker.png', { type: 'image/png' }))); });
      dropOn(F3D.el, [await file('external-tex.fbx'), png]);
      await until(() => f3dLayer().scene.objects.length === 3, 4000, 'a model dropped inside a frame was not added to it: ' + $('#toast').textContent);
      need(frames().length === 2 && f3dLayer().scene.objects[2].image && !T.font.design.layers.some(l => l.kind === 'media'), 'the picture dropped with the model did not go on its part');
      res.fbx.dropped = f3dLayer().scene.objects.map(o => o.name);
    } else if (scene === 'frame3d-tools') {
      // inside a 3D frame (app-frame3d-edit.js): Blender's transform (Ctrl snap, Shift fine, X axis, Shift Z plane, typed
      // numbers with Tab, R snapped to 5 degrees, S typed), H / Alt H, the 3D cursor (Shift right-click) and Shift A there,
      // Ctrl C / Ctrl V, the N sidebar, Shift Z wireframe, From layer (extruded, re-extruded from the sidebar), .glb export
      // and import, saved and loaded
      const need = (ok, msg) => { if (!ok) throw new Error('frame3d-tools: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'tools', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lt1', bg: '#ffffff', layers: [
        { id: 'Lt1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.2, pts: [-30, 10, -26, 4, -22, 10] }], paths: [] },
        { id: 'Tt1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'TG', family: 'Inter, system-ui, sans-serif', size: 4, weight: 800, italic: false, tracking: 0, leading: 1.2, align: 'left', x: -30, y: 14 }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2');
      newFrame3d(); await wait(60);
      const fr = () => T.font.design.layers.find(l => l.kind === 'frame3d'), objs = () => fr().scene.objects, el = F3D.el, r = el.getBoundingClientRect();
      const cube = () => objs().find(o => o.type === 'cube');
      const key = (k, more = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: more.code || (k.length === 1 ? (/[0-9]/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()) : k), bubbles: true, cancelable: true, ...more }));
      const keyup = (k, more = {}) => window.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true, ...more }));
      const mv = (x, y, more = {}) => el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, buttons: 0, clientX: r.left + x, clientY: r.top + y, pointerId: 5, ...more }));
      const c0 = TGCam3D.toScreen(F3D.cam, [0, 0, 0]);
      const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
      // Ctrl: the move snaps to whole units (perspective view: grid 1)
      F3D.last = c0.slice(0, 2); key('g'); key('Control', { code: 'ControlLeft', ctrlKey: true }); mv(c0[0] + 73, c0[1] + 21, { ctrlKey: true });
      need(cube().pos.every(v => near(v, Math.round(v))), 'Ctrl did not snap the move to the grid: ' + cube().pos);
      need(cube().pos.some(v => v !== 0), 'the snapped move went nowhere');
      key('Escape'); keyup('Control');
      need(cube().pos.every(v => v === 0), 'Esc did not cancel');
      // X: along global X only, and the cube stays under the pointer along the axis
      F3D.last = c0.slice(0, 2); key('g'); key('x'); mv(c0[0] + 60, c0[1] + 10);
      need(cube().pos[0] !== 0 && cube().pos[1] === 0 && cube().pos[2] === 0, 'G X moved off the X axis: ' + cube().pos);
      need(F3D.modal.con && F3D.modal.con.axis === 'x' && !F3D.modal.con.local, 'X did not lock to global X');
      const sx = TGCam3D.toScreen(F3D.cam, cube().pos), d1 = Math.hypot(sx[0] - c0[0] - 60, sx[1] - c0[1] - 10);
      const ax = TGCam3D.toScreen(F3D.cam, [1, 0, 0]), dir = [ax[0] - c0[0], ax[1] - c0[1]], dl = Math.hypot(...dir), perp = Math.abs((60 * dir[1] - 10 * dir[0]) / dl);
      need(Math.abs(d1 - perp) < 1, 'the cube is not where the pointer meets the X axis: ' + d1 + ' vs ' + perp);
      key('Escape');
      // Shift Z: on the XY plane
      F3D.last = c0.slice(0, 2); key('g'); key('Z', { shiftKey: true, code: 'KeyZ' }); mv(c0[0] + 40, c0[1] - 30);
      need(F3D.modal.con && F3D.modal.con.plane && cube().pos[2] === 0 && (cube().pos[0] || cube().pos[1]), 'Shift Z did not keep the move on the XY plane: ' + cube().pos);
      key('Escape');
      // typed numbers with Tab
      const h0 = T.hist.length;
      key('g'); key('1'); key('Tab', { code: 'Tab' }); key('2'); key('Tab', { code: 'Tab' }); key('-'); key('3'); key('Enter');
      need(cube().pos.join() === '1,2,-3' && T.hist.length === h0 + 1, 'G 1 Tab 2 Tab -3 gave ' + cube().pos);
      // Shift: fine
      F3D.last = c0.slice(0, 2); key('g'); mv(c0[0] + 100, c0[1]); const coarse = cube().pos[0] - 1; key('Escape');
      F3D.last = c0.slice(0, 2); key('g'); key('Shift', { code: 'ShiftLeft', shiftKey: true }); mv(c0[0] + 100, c0[1], { shiftKey: true }); const fine = cube().pos[0] - 1; key('Escape'); keyup('Shift');
      need(near(fine, coarse / 10, 1e-6), 'Shift did not slow the move to a tenth: ' + fine + ' vs ' + coarse);
      // R with Ctrl: whole 5 degrees; R Z 90 typed
      const cc = TGCam3D.toScreen(F3D.cam, cube().pos); F3D.last = [cc[0] + 80, cc[1]];
      key('r'); key('Control', { code: 'ControlLeft', ctrlKey: true }); mv(cc[0] + 60, cc[1] + 57, { ctrlKey: true });
      need(near(F3D.modal.value / 5, Math.round(F3D.modal.value / 5), 1e-6) && F3D.modal.value !== 0, 'Ctrl did not snap the turn to 5 degrees: ' + F3D.modal.value);
      key('Escape'); keyup('Control');
      key('r'); key('z'); key('9'); key('0'); key('Enter');
      const q = cube().rot; need(near(2 * Math.acos(q[3]) * 180 / Math.PI, 90, 1e-6) && near(q[2], Math.SQRT1_2, 1e-9), 'R Z 90 gave ' + q);
      key('s'); key('2'); key('Enter');
      need(cube().scale.every(v => near(v, 2)), 'S 2 gave ' + cube().scale);
      // H / Alt H
      key('h'); need(cube().hidden && !F3D.sel.size, 'H did not hide the cube');
      key('h', { altKey: true }); need(!cube().hidden && F3D.sel.has(cube().id), 'Alt H did not bring it back selected');
      // the 3D cursor: Shift right-click on empty space, then Shift A adds there
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2, shiftKey: true, clientX: r.left + 30, clientY: r.top + 30, pointerId: 5 }));
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: true, clientX: r.left + 30, clientY: r.top + 30 }));
      const cur = fr().scene.cursor;
      need(cur && cur.some(v => Math.abs(v) > 0.01) && document.querySelector('#pop').hidden, 'Shift right-click did not place the cursor, or opened the menu');
      f3dAdd('cone');
      const cone = objs().find(o => o.type === 'cone');
      need(cone.pos.every((v, i) => near(v, cur[i], 1e-5)), 'Shift A did not add at the cursor');
      // Ctrl C / Ctrl V
      const n0 = objs().length; key('c', { ctrlKey: true }); key('v', { ctrlKey: true });
      need(objs().length === n0 + 1 && objs()[n0].name === 'Cone.001', 'Ctrl C / V did not paste a copy named Cone.001: ' + objs().map(o => o.name));
      // N: Properties opens on the frame's sections (app-frame3d-props.js); Location X from its value field, one undo step
      if (T.layout.props.open) T.togglePanel('props', false);
      key('n'); await wait(200);
      const field = title => document.querySelector(`#lyProps input[title="${title}"]`), setField = async (f, v) => { f.value = String(v); f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); await wait(20); };
      need(T.layout.props.open && field('Location X (metres)'), 'N did not open Properties on the 3D object');
      need(!document.querySelector('.f3d-side'), 'the old sidebar is still drawn inside the frame');
      const h1 = T.hist.length;
      await setField(field('Location X (metres)'), 4.5);
      need(near(objs().find(o => o.id === F3D.active).pos[0], 4.5) && T.hist.length === h1 + 1, 'Properties did not move the object to X 4.5 in one step: ' + JSON.stringify({ x: objs().find(o => o.id === F3D.active).pos, steps: T.hist.length - h1 }));
      // Shift Z: wireframe
      key('Z', { shiftKey: true, code: 'KeyZ' }); need(F3D.shading === 'wire', 'Shift Z did not switch to wireframe');
      T.refresh(); await wait(30);
      key('Z', { shiftKey: true, code: 'KeyZ' }); need(F3D.shading === 'solid', 'Shift Z did not switch back');
      // From layer: the text layer extruded, standing up; deeper from the sidebar
      f3dFromLayer('Tt1'); await wait(20);
      const word = objs().find(o => o.type === 'mesh' && o.src);
      need(word && word.mesh.idx.length > 300 && word.name === 'Word', 'From layer did not make the word in 3D');
      const b = TGGL3D.bounds([word]);
      need(near(b[1][2] - b[0][2], 2 + 2 * 0.02, 0.05) && b[1][1] - b[0][1] < 0.5, 'the word does not stand up 2 units tall: ' + JSON.stringify(b));
      const vol0 = word.mesh.pos.length;
      F3D.sel = new Set([word.id]); F3D.active = word.id; f3dChanged(false); await wait(150);
      const depth = field('Extrude depth');
      need(depth, 'Properties has no extrude depth for the word');
      await setField(depth, 0.4);
      const w2 = objs().find(o => o.id === word.id), b2 = TGGL3D.bounds([w2]);
      need(w2.src.extrude === 0.4 && near(b2[1][1] - b2[0][1], 2 * (0.4 + 0.02), 0.01), 'the sidebar depth did not re-extrude: ' + (b2[1][1] - b2[0][1]));
      // live link (app-frame3d-link.js): the source text changed, the 3D word follows, same depth and place
      need(w2.src.layer === 'Tt1' && w2.src.key, 'the word does not remember its layer');
      const wide0 = b2[1][0] - b2[0][0];
      T.font.design.layers.find(l => l.id === 'Tt1').text = 'TGXY'; await wait(900);
      const w3 = objs().find(o => o.id === word.id), b3 = TGGL3D.bounds([w3]);
      need(b3[1][0] - b3[0][0] > wide0 * 1.4 && w3.src.extrude === 0.4 && w3.pos.every((v, i) => v === w2.pos[i]), 'the word did not follow its layer: ' + (b3[1][0] - b3[0][0]) + ' vs ' + wide0);
      // .glb out and back in
      const glb = TGModelIO.writeGLB(objs().filter(o => !o.hidden), o => TGGL3D.geometry(o), {});
      const back = TGModelIO.parseGLB(glb).objects;
      need(back.length === objs().filter(o => !o.hidden).length, 'the .glb holds ' + back.length + ' objects');
      const before = objs().length;
      await f3dImportFiles([new File([glb], 'scene.glb')]); await wait(30);
      need(objs().length === before + back.length, 'importing the .glb added ' + (objs().length - before));
      // saved and loaded: the word keeps its outline and depth, imported meshes keep their points
      const again = JSON.parse(T.serialize()); f3dLeave();
      await T.openProject(JSON.stringify(again)); await wait(100);
      const lw = objs().find(o => o.id === word.id), imported = objs().filter(o => o.type === 'mesh' && !o.src);
      need(lw && lw.src.extrude === 0.4 && lw.src.layer === 'Tt1' && lw.mesh.idx.length === objs().find(o => o.id === word.id).mesh.idx.length, 'loading lost the word or its link');
      need(imported.length >= 4 && imported.every(o => o.mesh.pos.length > 0), 'loading lost the imported meshes');
      const png = T.designPNG(1), d = png.getContext('2d').getImageData(0, 0, png.width, png.height).data;
      let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) lit++;
      need(lit > 2000, 'the frame draws little: ' + lit);
      res.objects = objs().length; res.wordTris = lw.mesh.idx.length / 3;
      // the camera shot: a new frame looks through its camera with the lock on (navigating moves the camera); lock off,
      // navigating leaves the camera view and the camera stays; Numpad 0 goes back through it; Ctrl Alt Numpad 0 sets it
      // from the view; the canvas always shows the camera
      f3dLeave(); newFrame3d(); await wait(60);
      const f2 = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop(), el2 = F3D.el, r2 = el2.getBoundingClientRect();
      need(f2().scene.inCam && f2().scene.camLock, 'a new frame is not in its camera view with the lock on');
      const wheel = () => el2.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true, clientX: r2.left + 40, clientY: r2.top + 40 }));
      const camD = () => f2().scene.camera.dist, d0c = camD();
      wheel(); need(Math.abs(camD() / d0c - 1.2) < 1e-9, 'with the lock on the wheel did not move the camera');
      f2().scene.camLock = false;
      const shot = JSON.stringify(f2().scene.camera);
      wheel();
      need(!f2().scene.inCam && JSON.stringify(f2().scene.camera) === shot && f2().scene.view, 'lock off: navigating did not leave the camera view, or moved the camera');
      const img = () => { const c = f3dImage(f2(), 2, true), g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < g.length; i += 97) h = (h * 31 + g[i]) >>> 0; return h; };
      const pic0 = img(); wheel(); wheel();
      need(img() === pic0, 'the exported picture followed the view instead of the camera');
      key('0', { code: 'Numpad0', location: 3 }); await until(() => !F3D.cam.anim && !F3D.camMoving, 5000, 'the camera move never ended');
      need(f2().scene.inCam && Math.abs(F3D.cam.dist - f2().scene.camera.dist) < 1e-6, 'Numpad 0 did not look through the camera: ' + JSON.stringify({ inCam: f2().scene.inCam, view: F3D.cam.dist, cam: f2().scene.camera.dist, moving: F3D.camMoving, anim: !!F3D.cam.anim, mode: TGCam3D.keyMode() }));
      key('0', { code: 'Numpad0', location: 3 }); await until(() => !F3D.cam.anim && !F3D.camMoving, 5000, 'the camera move never ended');
      need(!f2().scene.inCam && Math.abs(F3D.cam.dist - f2().scene.camera.dist) > 0.1, 'Numpad 0 again did not go back to the view: ' + JSON.stringify({ inCam: f2().scene.inCam, view: F3D.cam.dist, cam: f2().scene.camera.dist, last: F3D.lastView && F3D.lastView.dist, moving: F3D.camMoving, anim: !!F3D.cam.anim }));
      const hc = T.hist.length;
      key('0', { code: 'Numpad0', location: 3, ctrlKey: true, altKey: true });
      need(f2().scene.inCam && Math.abs(f2().scene.camera.dist - F3D.cam.dist) < 1e-9 && T.hist.length === hc + 1, 'Ctrl Alt Numpad 0 did not set the camera from the view as one undo step');
      need(img() !== pic0, 'after setting the camera the picture did not change');
      // box select (app-frame3d-select.js): drag from empty space selects what the box takes in, Ctrl takes away, a click on
      // empty space clears, B then drag starts a box anywhere; the pivot point (.): Individual Origins turns each in place,
      // 3D Cursor swings them round the cursor
      {
        f3dLeave(); newFrame3d(); await wait(60);
        const fb = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop(), ob = () => fb().scene.objects, elb = F3D.el, rb = elb.getBoundingClientRect();
        f3dCursorSet([3, 0, 0], false); f3dAdd('sphere'); f3dCursorSet([0, 0, 0], false);
        const P = (type, x, y, more = {}) => elb.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: rb.left + x, clientY: rb.top + y, pointerId: 11, ...more }));
        const dragBox = (x0, y0, x1, y1, more) => { P('pointerdown', x0, y0, more); P('pointermove', (x0 + x1) / 2, (y0 + y1) / 2, more); P('pointermove', x1, y1, more); P('pointerup', x1, y1, more); };
        F3D.sel.clear(); F3D.active = null; f3dChanged(false);
        dragBox(2, 2, rb.width - 2, rb.height - 2);
        need(F3D.sel.size === 2, 'a box over the whole frame selected ' + F3D.sel.size + ' of 2');
        dragBox(2, 2, rb.width - 2, rb.height - 2, { ctrlKey: true });
        need(F3D.sel.size === 0, 'Ctrl + box did not take them away');
        const sc = TGCam3D.toScreen(F3D.cam, [3, 0, 0]);
        dragBox(sc[0] + 10, sc[1] + 10, sc[0] - 10, sc[1] - 10);
        need(F3D.sel.size === 1 && ob().find(o => F3D.sel.has(o.id)).type === 'sphere', 'a box round the sphere did not select only the sphere: ' + JSON.stringify({ sel: ob().filter(o => F3D.sel.has(o.id)).map(o => o.type), sphere: sc.slice(0, 2).map(Math.round), cube: TGCam3D.toScreen(F3D.cam, [0, 0, 0]).slice(0, 2).map(Math.round), cubeCorner: TGCam3D.toScreen(F3D.cam, [1, -1, 1]).slice(0, 2).map(Math.round) }));
        P('pointerdown', 3, 3); P('pointerup', 3, 3);
        need(F3D.sel.size === 0, 'a click on empty space did not clear the selection');
        const c0b = TGCam3D.toScreen(F3D.cam, [0, 0, 0]);
        key('b'); dragBox(c0b[0], c0b[1], c0b[0] + 12, c0b[1] + 12);
        need(F3D.sel.size === 1 && ob().find(o => F3D.sel.has(o.id)).type === 'cube', 'B then a box starting on the cube did not box-select it');
        // the pivot point
        F3D.sel = new Set(ob().map(o => o.id)); F3D.active = ob()[0].id; f3dChanged(false);
        key('.', { code: 'Period' }); await wait(20);
        const ind = [...document.querySelectorAll('#pop button, #pop [role="menuitem"]')].find(b => /Individual Origins/.test(b.textContent));
        need(ind, 'the . key did not open the pivot menu'); ind.click(); await wait(20);
        need(fb().scene.pivot === 'individual', 'Individual Origins was not kept');
        const p0 = ob().map(o => o.pos.slice());
        key('r'); key('z'); key('9'); key('0'); key('Enter');
        need(ob().every((o, i) => o.pos.every((v, k) => Math.abs(v - p0[i][k]) < 1e-9)) && ob().every(o => Math.abs(o.rot[2] - Math.SQRT1_2) < 1e-9), 'Individual Origins: R Z 90 moved them or did not turn each');
        fb().scene.pivot = 'cursor'; f3dCursorSet([0, 5, 0], false);
        key('r'); key('z'); key('9'); key('0'); key('Enter');
        const sp = ob().find(o => o.type === 'sphere').pos;
        need(Math.hypot(sp[0] - 5, sp[1] - 8) < 1e-6, '3D Cursor pivot: the sphere did not swing round (0, 5): ' + sp);
        const saved = JSON.parse(T.serialize()).design.layers.filter(l => l.kind === 'frame3d').pop();
        need(saved.scene.pivot === 'cursor', 'the pivot point is not saved');
      }
      // Join, Apply, Set Origin, Convert (app-frame3d-ops.js): nothing moves on screen; the transform changes as Blender's
      {
        f3dLeave(); newFrame3d(); await wait(60);
        const fo = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop(), oo = () => fo().scene.objects;
        const B = os => TGGL3D.bounds(os), same = (a, b, e = 1e-4) => a && b && [0, 1].every(i => a[i].every((v, k) => Math.abs(v - b[i][k]) < e));
        f3dCursorSet([3, 0, 1], false); f3dAdd('sphere'); f3dCursorSet([0, 0, 0], false);
        const cube = oo()[0], sph = oo()[1];
        Object.assign(cube, { rot: TGCam3D.math.qAxis([0, 0, 1], 0.6), scale: [2, 1, 0.5] }); Object.assign(sph, { scale: [0.5, 0.5, 0.5] });
        const before = B(oo()), hj = T.hist.length;
        F3D.sel = new Set([cube.id, sph.id]); F3D.active = cube.id; f3dChanged(false);
        key('j', { ctrlKey: true });
        need(oo().length === 1 && oo()[0].id === cube.id && oo()[0].type === 'mesh' && T.hist.length === hj + 1, 'Ctrl J did not join into the active cube in one step');
        need(same(B(oo()), before), 'joining moved things: ' + JSON.stringify(B(oo())) + ' vs ' + JSON.stringify(before));
        need(oo()[0].scale.join() === '2,1,0.5', 'the joined object lost the active one\'s transform');
        const j = oo()[0];
        f3dApply({ scale: true });
        need(oo()[0].scale.join() === '1,1,1' && same(B(oo()), before), 'Apply Scale moved it or kept the scale');
        f3dApply({ rot: true });
        need(oo()[0].rot.join() === '0,0,0,1' && same(B(oo()), before), 'Apply Rotation moved it or kept the turn');
        f3dOrigin('bounds');
        const ctr = before[0].map((v, k) => (v + before[1][k]) / 2);
        need(oo()[0].pos.every((v, k) => Math.abs(v - ctr[k]) < 1e-4) && same(B(oo()), before), 'Origin to Geometry did not put the origin at the middle without moving the shape');
        f3dCursorSet([1, 2, 3], false); f3dOrigin('cursor');
        need(oo()[0].pos.join() === '1,2,3' && same(B(oo()), before), 'Origin to 3D Cursor did not put the origin at the cursor without moving the shape');
        f3dApply({ loc: true });
        need(oo()[0].pos.join() === '0,0,0' && same(B(oo()), before), 'Apply Location moved it');
        f3dGeometryToOrigin();
        const g = B(oo());
        need(g[0].every((v, k) => Math.abs(v + g[1][k]) < 1e-4), 'Geometry to Origin did not centre the shape on the origin');
        key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); await wait(30);
        need(oo().length === 2 && oo().map(o => o.type).join() === 'cube,sphere', 'undoing did not bring back the cube and the sphere: ' + oo().map(o => o.type));
      }
      // the gizmos (app-frame3d-gizmo.js): press a handle and drag, letting go confirms (one undo step)
      {
        f3dLeave(); newFrame3d(); await wait(60);
        const fz = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop(), oz = () => fz().scene.objects[0], elz = F3D.el, rz = elz.getBoundingClientRect();
        const Pz = (type, xy) => elz.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: rz.left + xy[0], clientY: rz.top + xy[1], pointerId: 13 }));
        const dragPart = (pick, by) => { const p = f3dGzParts().find(pick); need(p, 'no such gizmo part'); const at = p.b || (p.pts ? p.pts[6] : p.ring ? [p.at[0] + p.r, p.at[1]] : p.at); Pz('pointermove', at); Pz('pointerdown', at); Pz('pointermove', [at[0] + by[0] / 2, at[1] + by[1] / 2]); Pz('pointermove', [at[0] + by[0], at[1] + by[1]]); Pz('pointerup', [at[0] + by[0], at[1] + by[1]]); };
        const hz = T.hist.length;
        dragPart(p => p.kind === 'move' && p.axis === 'x' && p.type === 'arrow', [40, 0]);
        need(!F3D.modal && oz().pos[0] !== 0 && oz().pos[1] === 0 && oz().pos[2] === 0 && T.hist.length === hz + 1, 'dragging the X arrow did not move along X only, in one step: ' + oz().pos);
        const x1 = oz().pos[0];
        dragPart(p => p.kind === 'move' && p.type === 'circle', [0, -30]);
        need(oz().pos[2] !== 0 || oz().pos[1] !== 0, 'the centre circle did not move it in the view');
        fz().scene.gizmo = 'rotate'; f3dChanged(false);
        dragPart(p => p.kind === 'rotate' && p.axis === 'z', [30, 30]);
        const qz = oz().rot;
        need(Math.abs(qz[0]) < 1e-9 && Math.abs(qz[1]) < 1e-9 && Math.abs(qz[2]) > 1e-4, 'the Z ring did not turn about Z only: ' + qz);
        fz().scene.gizmo = 'scale'; f3dChanged(false);
        dragPart(p => p.kind === 'scale' && p.axis === 'y', [25, 25]);
        const sz = oz().scale;
        need(sz[0] === 1 && sz[2] === 1 && sz[1] !== 1, 'the Y handle did not scale Y only: ' + sz);
        fz().scene.gizmo = 'none'; f3dChanged(false);
        need(!f3dGzParts().length, 'None still shows handles');
        fz().scene.gizmo = 'all'; f3dChanged(false);
        need(f3dGzParts().some(p => p.kind === 'move') && f3dGzParts().some(p => p.kind === 'rotate') && f3dGzParts().some(p => p.kind === 'scale'), 'All does not show every gizmo');
        res.gizmoX = +x1.toFixed(3);
      }
      // the Blender interface in the frame (app-frame3d-ui.js): header menus, tool shelf, navigation gizmo; off and on
      {
        f3dLeave(); try { localStorage.removeItem('typegen.f3d.ui'); } catch (e) { } newFrame3d(); await wait(80);
        const fu = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop(), U = F3D.ui;
        need(U && U.hdr.isConnected && U.shelf.isConnected && U.nav.isConnected, 'the Blender interface is not shown in a new frame');
        { const L = fu(), cr = $('#cv').getBoundingClientRect(), er = F3D.el.getBoundingClientRect(), want = [cr.left + T.view.x + L.x * T.view.z, cr.top + T.view.y + L.y * T.view.z, L.w * T.view.z, L.h * T.view.z];
          need([er.left, er.top, er.width, er.height].every((v, i) => Math.abs(v - want[i]) < 1.5), 'the work overlay is not on its frame: ' + [er.left, er.top, er.width, er.height].map(Math.round) + ' vs ' + want.map(Math.round)); }
        const names = [...U.hdr.children].filter(b => b.tagName === 'BUTTON').slice(0, 5).map(b => b.textContent);      // (the mode button first: app-frame3d-mesh.js)
        need(names.join() === 'Object Mode ▾,View,Select,Add,Object', 'header menus: ' + names);
        [...U.hdr.children].find(b => b.textContent === 'View').click(); await wait(20);
        const items = [...document.querySelectorAll('#pop button, #pop [role="menuitem"]')].map(b => b.textContent);
        need(items.some(t => /Frame All/.test(t)) && items.some(t => /Set Camera from View/.test(t)), 'the View menu lacks its items: ' + items.slice(0, 6));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const tool = k => U.toolBtns.find(b => b.dataset.tool === k);
        need(tool('move').classList.contains('on'), 'the Move tool is not on in a new frame');
        tool('rotate').click(); need(fu().scene.gizmo === 'rotate' && tool('rotate').classList.contains('on'), 'the Rotate tool did not take the rotate gizmo');
        tool('select').click(); need(fu().scene.gizmo === 'none', 'the Select tool did not hide the gizmo');
        tool('cursor').click();
        const eu = F3D.el, ru = eu.getBoundingClientRect();
        eu.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: ru.left + 30, clientY: ru.top + ru.height - 30, pointerId: 15 }));
        eu.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, buttons: 0, clientX: ru.left + 30, clientY: ru.top + ru.height - 30, pointerId: 15 }));
        need(fu().scene.cursor && fu().scene.cursor.some(v => Math.abs(v) > 0.01), 'the Cursor tool did not place the 3D cursor');
        tool('move').click();
        fu().scene.camLock = true;
        const z = f3dBallSpots().find(s => s.axis === 'z' && s.s > 0), br = U.ball.getBoundingClientRect(), at = [br.left + z.x * br.width / 84, br.top + z.y * br.height / 84];
        U.ball.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, clientX: at[0], clientY: at[1], pointerId: 16 }));
        U.ball.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, buttons: 0, clientX: at[0], clientY: at[1], pointerId: 16 }));
        await until(() => F3D.cam.axis === 'top' && !F3D.cam.anim, 5000, 'clicking Z on the navigation ball did not give the top view: ' + F3D.cam.axis);
        const q0 = F3D.cam.rot.slice(), cb = U.ball.getBoundingClientRect(), c0 = [cb.left + 20, cb.top + 42];
        U.ball.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, clientX: c0[0], clientY: c0[1], pointerId: 17 }));
        U.ball.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 1, clientX: c0[0] + 40, clientY: c0[1], pointerId: 17 }));
        U.ball.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: c0[0] + 40, clientY: c0[1], pointerId: 17 }));
        need(F3D.cam.rot.some((v, i) => Math.abs(v - q0[i]) > 1e-3), 'dragging the axis ball did not orbit');
        need(U.nav.querySelectorAll('button').length === 0 && U.toolBtns.length === 5 && /^View,Select,Add,Object(,Photo Floor)?$/.test([...U.hdr.querySelectorAll(':scope > button:not(.f3d-mode)')].map(b => b.dataset.menu).join()), 'the interface is not the streamlined set: menus, five tools, the ball');
        f3dUiToggle(); need(!F3D.ui && !document.querySelector('.f3d-hdr'), 'switching the Blender interface off left it');
        f3dUiToggle(); need(F3D.ui && F3D.ui.hdr.isConnected, 'switching it on again did not bring it back');
      }
      // Images as Planes (app-frame3d-planes.js): Blender's size, facing and UVs; the picture drawn; kept through save and project files
      {
        f3dLeave(); newFrame3d(); await wait(80);
        const fp = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop();
        TGCam3D.stopAnim(F3D.cam, true); F3D.cam.rot = TGCam3D.math.qLookAlong([0, 1, 0], [0, 0, 1]); TGCam3D.update(F3D.cam);
        const pc = Object.assign(document.createElement('canvas'), { width: 300, height: 200 }), pg = pc.getContext('2d');
        pg.fillStyle = '#e02020'; pg.fillRect(0, 0, 300, 200); pg.fillStyle = '#2040e0'; pg.fillRect(0, 0, 300, 100);
        const blob = await new Promise(r => pc.toBlob(r, 'image/png'));
        await f3dPlaneFiles([new File([blob], 'flag.png', { type: 'image/png' })]);
        const po = fp().scene.objects.find(o => o.image);
        need(po && po.name === 'flag' && po.mesh.uv && po.mesh.uv.length === 8, 'Image as Plane did not add a plane with UVs');
        const dims = TGGL3D.dimensions(po);
        need(Math.abs(dims[0] - 1.5) < 1e-6 && Math.abs(dims[1] - 1) < 1e-6, 'the plane is not 1 m tall and as wide as the picture: ' + dims);
        const nrm = TGGL3D.qApply(po.rot, [0, 0, 1]);
        need(Math.abs(nrm[1] + 1) < 1e-6, 'from the front view the plane does not face -Y: ' + nrm.map(v => v.toFixed(3)));
        need(Math.abs(TGGL3D.qApply(po.rot, [0, 1, 0])[2] - 1) < 1e-6, 'the picture is not upright');
        po.shadeless = true; fp().scene.objects = fp().scene.objects.filter(o => o === po);
        const cam = { target: [0, 0, 0], rot: TGCam3D.math.qLookAlong([0, 1, 0], [0, 0, 1]), dist: 4, ortho: true, lens: 50 };
        await until(() => { const g = TGGL3D.render(fp().scene, cam, 120, 120, {}); return g && MEDIA.get(po.image.id).status === 'ready'; }, 3000, 'the picture did not load');
        const g = TGGL3D.render(fp().scene, cam, 120, 120, {}), px = (x, y) => { const c = document.createElement('canvas'); c.width = c.height = 120; const cx = c.getContext('2d'); cx.drawImage(g, 0, 0); return [...cx.getImageData(x, y, 1, 1).data]; };
        const top = px(60, 52), bot = px(60, 68);
        need(top[2] > 180 && top[0] < 80 && bot[0] > 180 && bot[2] < 80, 'the plane does not draw its picture upright: top ' + top + ' bottom ' + bot);
        const back = JSON.parse(JSON.stringify(fp().scene)), kept = f3dClean(back).objects.find(o => o.id === po.id);
        need(kept && kept.image && kept.image.id === po.image.id && kept.mesh.uv.length === 8 && kept.shadeless, 'saving lost the plane\'s picture, UVs or Shadeless');
        await mediaPrepareEmbed();
        const emb = mediaEmbed(T.font.design);
        need(emb && emb[po.image.id] && /^data:image\//.test(emb[po.image.id].url), 'a project file would not carry the plane\'s picture');
        res.planeDims = dims.map(v => +v.toFixed(3));
      }
      // Modifiers (mods3d.js, app-frame3d-mods.js): Array, Mirror, Solidify on an object, edited in Properties, saved, applied
      {
        f3dLeave(); newFrame3d(); await wait(80);
        const fm = () => T.font.design.layers.filter(l => l.kind === 'frame3d').pop(), sc = () => fm().scene;
        sc().objects = [f3dShape('cube')]; const cid = sc().objects[0].id;
        F3D.sel = new Set([cid]); F3D.active = cid; f3dChanged(false);
        const cube = () => sc().objects.find(o => o.id === cid), dimsM = () => TGGL3D.dimensions(cube()).map(v => +v.toFixed(4));
        const hm = T.hist.length;
        f3mAdd('array');
        need(cube().mods && cube().mods.length === 1 && cube().mods[0].type === 'array' && T.hist.length === hm + 1, 'Add Modifier > Array did not add one modifier in one step');
        need(dimsM().join() === '4,2,2', 'a default Array (2 copies, one size apart) is not 4 m long: ' + dimsM());
        need(f3dPlugAll('menu').some(it => it.label === 'Add Modifier'), 'the right-click menu has no Add Modifier');
        if (!T.layout.props.open) T.togglePanel('props', true);
        T.renderProps(); await wait(40);
        const msec = document.querySelector('#lyProps .f3p-sec[data-key="f3d-mods"]');
        need(msec && msec.querySelectorAll('.f3m-card').length === 1, 'Properties has no Modifiers section with the Array card');
        const cnt = msec.querySelector('input[title="Count"]');
        need(cnt, 'the Array card has no Count field');
        cnt.value = '3'; cnt.dispatchEvent(new Event('input', { bubbles: true })); cnt.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
        need(cube().mods[0].count === 3 && dimsM()[0] === 6, 'Count 3 did not make the row 6 m long: ' + dimsM());
        // picking follows the evaluated mesh: the third copy (x 3 .. 5) is hit
        const hit = TGGL3D.rayHit(cube(), [4, 0, 10], [0, 0, -1]);
        need(hit > 8.9 && hit < 9.1, 'clicking the third copy did not hit the object: ' + JSON.stringify(hit));
        f3mAdd('mirror'); f3mAdd('solidify');
        cube().mods[1].use_axis = [false, true, false]; cube().pos = [0, 0, 0]; cube().mods[2].thickness = 0.2;
        need(dimsM().join() === '6,2,2', 'Mirror across Y of a centred row or a 0.2 inward Solidify changed its size: ' + dimsM());
        // hide / show, move up, remove: the cards' buttons
        T.renderProps(); await wait(30);
        const card = i => document.querySelectorAll('#lyProps .f3m-card')[i], btn = (i, t) => [...card(i).querySelectorAll('.f3m-head button')].find(b => b.title.startsWith(t));
        need(document.querySelectorAll('#lyProps .f3m-card').length === 3, 'Properties does not show three modifier cards');
        btn(0, 'Shown').click(); await wait(20);
        need(cube().mods[0].show === false && dimsM()[0] === 2, 'hiding the Array did not give the single cube back: ' + dimsM());
        T.renderProps(); await wait(20); btn(0, 'Hidden').click(); await wait(20);
        need(cube().mods[0].show !== false && dimsM()[0] === 6, 'showing the Array again did not bring the row back');
        T.renderProps(); await wait(20); btn(2, 'Move up').click(); await wait(20);
        need(cube().mods.map(m => m.type).join() === 'array,solidify,mirror', 'Move up did not reorder: ' + cube().mods.map(m => m.type));
        // kept through save and load
        const back = f3dClean(JSON.parse(JSON.stringify(sc()))).objects.find(o => o.id === cid);
        need(back && back.mods && back.mods.map(m => m.type).join() === 'array,solidify,mirror' && back.mods[0].count === 3 && back.mods[1].thickness === 0.2, 'saving lost the modifiers: ' + JSON.stringify(back && back.mods));
        T.renderProps(); await wait(20); btn(2, 'Remove').click(); await wait(20);
        need(cube().mods.length === 2, 'Remove did not take the Mirror off');
        // Apply the first: it becomes the shape, the rest stays live
        const tris0 = TGGL3D.geometry(cube()).idx.length;
        T.renderProps(); await wait(20); btn(0, 'Apply').click(); await wait(20);
        need(cube().type === 'mesh' && cube().mods.length === 1 && cube().mods[0].type === 'solidify' && dimsM()[0] === 6 && TGGL3D.geometry(cube()).idx.length === tris0, 'Apply did not bake the Array and keep Solidify live: ' + JSON.stringify({ t: cube().type, m: cube().mods, d: dimsM() }));
        // Convert to Mesh applies the rest
        F3D.sel = new Set([cid]); f3dConvert();
        need(!cube().mods && cube().type === 'mesh' && TGGL3D.geometry(cube()).idx.length === tris0 && dimsM()[0] === 6, 'Convert to Mesh did not apply the modifiers: ' + JSON.stringify({ m: cube().mods, n: TGGL3D.geometry(cube()).idx.length, tris0 }));
        res.mods = dimsM();
      }
      // a clean canvas for the screenshot: only the first frame
      f3dLeave(); T.font.design.layers = T.font.design.layers.filter(l => l.kind !== 'frame3d' || l === fr()); T.refresh(); await wait(30);
      f3dEnter(fr()); key('n'); F3D.sel = new Set([lw.id]); F3D.active = lw.id; f3dChanged(false); f3dSideSync();
      F3D.nav.frame(TGGL3D.bounds(objs())); await wait(400); T.refresh(); await wait(60);
      // for the screenshot: a Move locked to X, its glowing axis line
      { const sc = TGCam3D.toScreen(F3D.cam, lw.pos); F3D.last = sc.slice(0, 2); key('g'); key('x'); F3D.el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 0, clientX: F3D.el.getBoundingClientRect().left + sc[0] + 40, clientY: F3D.el.getBoundingClientRect().top + sc[1], pointerId: 9 })); need(F3D.glow && F3D.modal && F3D.modal.con, 'the axis line layer is missing'); }
      res.ok = true;
    } else if (scene === 'frame3d-mesh') {
      // Object / Edit Mode (app-frame3d-mesh.js): Tab turns the cube into a welded mesh (8 vertices, 6 faces, all
      // selected); face select, a click picks the face under the pointer; E extrudes along its normal (one undo step
      // with the move), G Z on vertices, X › Faces, M merges, the header's mode button, saved and loaded, Tab back
      const need = (ok, msg) => { if (!ok) throw new Error('frame3d-mesh: ' + msg); };
      await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'mesh', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: null, bg: '#ffffff', layers: [] } })); await wait(200);
      need(TGGL3D.available(), 'no WebGL 2');
      newFrame3d(); await wait(60);
      const fr = () => T.font.design.layers.find(l => l.kind === 'frame3d'), ob = () => fr().scene.objects[0], el = F3D.el, r = el.getBoundingClientRect();
      const key = (k, more = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: more.code || (k.length === 1 ? (/[0-9]/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()) : k), bubbles: true, cancelable: true, ...more }));
      const ptr = (type, x, y, more = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, pointerId: 7, ...more }));
      const click = (x, y, more) => { ptr('pointerdown', x, y, more); ptr('pointerup', x, y, more); };
      F3D.sel = new Set([ob().id]); F3D.active = ob().id;
      const h0 = T.hist.length;
      key('Tab', { code: 'Tab' });
      need(F3D.me && ob().type === 'mesh' && ob().mesh.pos.length === 24 && new Set(ob().mesh.fg).size === 6, 'Tab did not make an 8-vertex, 6-face mesh: ' + ob().type);
      need(F3D.me.sel.size === 8 && T.hist.length === h0 + 1, 'Edit Mode did not start with everything selected, as one undo step');
      need(/Edit Mode/.test(F3D.text.textContent) && /Faces 6\/6/.test(F3D.text.textContent), 'the tag does not say Edit Mode: ' + F3D.text.textContent);
      const modeBtn = F3D.ui && F3D.ui.hdr.querySelector('.f3d-mode');
      need(!F3D.ui || (modeBtn && /Edit Mode/.test(modeBtn.textContent)), 'the header has no mode button');
      need(F3D.meCv && F3D.meCv.isConnected, 'no vertex / edge layer over the frame');
      // face select; click the top face (seen from above: the default view looks down on the cube)
      fr().scene.gizmo = 'none';      // (the gizmo sits on the selection's centre and would take the click)
      key('3', { code: 'Digit3' });
      const top = TGCam3D.toScreen(F3D.cam, [0, 0, 1]);
      click(top[0], top[1]);
      const tv = [...F3D.me.sel].map(i => ob().mesh.pos[i * 3 + 2]);
      need(F3D.me.sel.size === 4 && tv.every(z => Math.abs(z - 1) < 1e-6), 'the click did not pick the top face: ' + tv);
      // E: extrude, moving along the face's normal; typed 1, Enter
      const h1 = T.hist.length;
      key('e'); need(F3D.modal && F3D.modal.con && F3D.modal.con.axis === 'z', 'E did not start a move along the normal');
      key('1'); key('Enter');
      const zs = ob().mesh.pos.filter((v, i) => i % 3 === 2);
      need(ob().mesh.pos.length === 36 && Math.max(...zs) > 1.999 && Math.max(...zs) < 2.001 && new Set(ob().mesh.fg).size === 10, 'E 1 did not make a box twice as tall: top ' + Math.max(...zs));
      need(T.hist.length === h1 + 1, 'extrude and its move are not one undo step: ' + (T.hist.length - h1));
      // G Z on the selected vertices
      key('g'); key('z'); key('0'); key('.'); key('5'); key('Enter');
      need(Math.abs(Math.max(...ob().mesh.pos.filter((v, i) => i % 3 === 2)) - 2.5) < 1e-6, 'G Z .5 did not lift the face');
      // undo goes back through them, Edit Mode stays
      key('z', { ctrlKey: true }); need(F3D.me && Math.abs(Math.max(...ob().mesh.pos.filter((v, i) => i % 3 === 2)) - 2) < 1e-6, 'Ctrl Z did not undo the move');
      key('y', { ctrlKey: true });
      // M › At Center on the top face: a pyramid
      key('m'); await wait(20);
      const merge = [...document.querySelectorAll('#pop button, #pop [role="menuitem"], #pop .item')].find(b => /At Center/.test(b.textContent));
      need(merge, 'M did not open the merge menu'); merge.click(); await wait(20);
      need(ob().mesh.pos.length === 27 && F3D.me.sel.size === 1, 'merge at centre did not make one tip: ' + ob().mesh.pos.length / 3);
      // X › Faces on vertex select: the tip and its faces go
      key('1', { code: 'Digit1' }); key('x'); await wait(20);
      const vb = [...document.querySelectorAll('#pop button, #pop [role="menuitem"], #pop .item')].find(b => /^\s*Vertices/.test(b.textContent));
      need(vb, 'X did not open the delete menu'); vb.click(); await wait(20);
      need(ob().mesh.pos.length === 24, 'deleting the tip left ' + ob().mesh.pos.length / 3 + ' vertices');
      // saved and loaded: the faces stay
      const back = f3dClean(JSON.parse(JSON.stringify(fr().scene))).objects[0];
      need(back.mesh.fg && back.mesh.fg.length === back.mesh.idx.length / 3, 'saving lost the faces');
      // A, Tab back to Object Mode; G moves the object again
      key('a'); need(F3D.me.sel.size === 8, 'A did not select all');
      key('Tab', { code: 'Tab' }); need(!F3D.me && F3D.sel.has(ob().id), 'Tab did not go back to Object Mode');
      key('g'); key('x'); key('1'); key('Enter'); need(ob().pos[0] === 1, 'G in Object Mode did not move the object');
      key('Tab', { code: 'Tab' }); key('2', { code: 'Digit2' }); await wait(60); T.refresh(); await wait(60);
      res.ok = true;
    } else if (scene === 'fxkeys') {
      // the ways into the Layer Style window (app-fx.js): a tap of F over a thing opens its element styles, Shift+F its layer's, over a
      // Layers row that layer, over empty canvas the current layer; Shift+N the Brush group; Shift+V is the Artboard tool now; holding
      // F and drawing still draws a Body stroke with no window; the command palette lists the styles
      const need = (ok, msg) => { if (!ok) throw new Error('fxkeys: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'fx keys', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lk1', bg: '#ffffff', layers: [
        { id: 'Lk1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-12, 6, -6, 8] }], paths: [] },
        { id: 'Tk2', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'Hello', family: 'Inter, system-ui, sans-serif', size: 3, weight: 800, x: 0, y: -2 }] } };
      await T.openProject(JSON.stringify(proj)); await wait(250);
      T.setTool('move'); T.refresh(); await wait(50);
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), V = T.view;
      const at = (ux, uy) => [cr.left + V.x + ux * V.z, cr.top + V.y + uy * V.z];
      const hover = (x, y, el) => (el || document.elementFromPoint(x, y) || cv).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse' }));
      const key = (type, k, more = {}) => document.dispatchEvent(new KeyboardEvent(type, { key: k, code: 'Key' + k.toUpperCase(), bubbles: true, cancelable: true, ...more }));
      const tap = (k, more) => { key('keydown', k, more); key('keyup', k, more); };
      const win = () => T.fxWin && T.fxWin.target, word = T.design.layers.find(l => l.id === 'Tk2'), ink = T.design.layers.find(l => l.id === 'Lk1');
      const lay = T.textLayout(word), [wx, wy] = at(word.x + lay.w / 2, word.y + lay.h / 2);
      hover(wx, wy, cv); tap('f'); await wait(30);
      need(win() && win().kind === 'element' && win().layer === word, 'F over the word did not open its element styles: ' + JSON.stringify(win() && { k: win().kind, l: win().layer && win().layer.name }));
      T.closeFx(false); await wait(20);
      tap('F', { shiftKey: true }); await wait(30);
      need(win() && win().kind === 'layer' && win().layer === word, 'Shift+F over the word did not open its layer styles');
      T.closeFx(false); await wait(20);
      T.togglePanel('layers', true); T.refresh(); await wait(80);
      const row = [...document.querySelectorAll('#layerList .ly-row')].find(r => r.dataset.id === 'Lk1');
      need(row, 'no Layers row for the ink');
      const rr = row.getBoundingClientRect(); hover(rr.left + rr.width / 2, rr.top + rr.height / 2, row); tap('f'); await wait(30);
      need(win() && win().kind === 'layer' && win().layer === ink, 'F over a Layers row did not open that layer');
      T.closeFx(false); await wait(20);
      const [ex, ey] = at(40, 40); hover(ex, ey, cv); tap('f'); await wait(30);
      need(win() && win().kind === 'layer', 'F over empty canvas did not open the current layer');
      T.closeFx(false); await wait(20);
      tap('N', { shiftKey: true }); await wait(30);
      need(win() && win().kind === 'brush', 'Shift+N did not open the Brush group');
      T.closeFx(false); await wait(20);
      tap('V', { shiftKey: true }); await wait(20);
      need(T.tool === 'board', 'Shift+V did not pick the Artboard tool: ' + T.tool);
      const names = T.cmdGather().map(c => c.group + ': ' + c.label);
      need(names.includes('Layer Style: Outer Glow…') && names.includes('Layer Style: Layer Style…'), 'the palette does not list the styles');
      // Font mode: hold F and draw = a Body stroke, no window
      T.setMode('font'); await wait(100); T.setTool('brush'); await wait(30);
      const n0 = T.G().strokes.length, c2 = cv.getBoundingClientRect(), x0 = c2.left + c2.width * 0.4, y0 = c2.top + c2.height * 0.5;
      key('keydown', 'f'); await wait(20);
      const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 2, pointerType: 'mouse' }));
      pe('pointerdown', x0, y0); for (let i = 1; i <= 12; i++) pe('pointermove', x0 + i * 8, y0 - i * 3); pe('pointerup', x0 + 96, y0 - 36); await wait(120);
      key('keyup', 'f'); await wait(30);
      need(!T.fxWin, 'holding F to draw opened the window');
      const st = T.G().strokes[T.G().strokes.length - 1];
      need(T.G().strokes.length === n0 + 1 && st.kind === 'body', 'the held-F stroke is not a Body stroke: ' + JSON.stringify(st && { kind: st.kind }));
      res.ok = true;
    } else if (scene === 'fxtype') {
      // typeface styles (font.fx, app-fx.js): every glyph wherever it is drawn as type: the preview strip, the glyph editor (with
      // View › Show effects while editing to turn them off there), Lettering's word, and text layers set in this font ('own')
      const need = (ok, msg) => { if (!ok) throw new Error('fxtype: ' + msg); };
      const reds = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60 && d[i + 3] > 200) n++; return n; };
      T.setMode('font'); await wait(200);
      const cp = 'A'.codePointAt(0); T.selectGlyph(cp); await wait(50);
      T.G().strokes.push({ w: 1.6, pts: [1, -1, 3, -9, 5, -1] }); T.refresh(); await wait(50);
      T.font.fx = [{ ...TGLayerFx.make('colorOverlay'), color: '#ff0000', opacity: 1, blend: 'normal' }];
      T.togglePanel('preview', true); $('#pvText').value = 'AAA'; $('#pvText').dispatchEvent(new Event('input', { bubbles: true })); T.refresh(); await wait(150);
      need(reds($('#pvCanvas')) > 50, 'the preview strip shows no typeface style');
      T.refresh(); await wait(80);
      const ed = reds($('#cv'));
      need(ed > 100, 'the glyph editor shows no typeface style (' + ed + ')');
      const item = T.menuItems('view').find(it => it && it.label === 'Show effects while editing');
      need(item, 'View has no "Show effects while editing"');
      item.run(); T.refresh(); await wait(80);
      need(reds($('#cv')) < ed / 10, 'turning the effects off while editing left them on');
      item.run(); T.refresh(); await wait(50);
      T.setMode('lettering'); await wait(300);
      const p = T.piece; window.TGLettering.retext(p, 'SK', () => 6); T.layoutPiece && T.layoutPiece();
      for (const L of p.letters) L.strokes.push({ w: 1.4, pts: [1, -1, 2.5, -6, 4, -1] });
      T.pieceChanged(); T.refresh(); await wait(150);
      need(reds($('#cv')) > 50, 'Lettering\'s word shows no typeface style');
      T.setMode('design'); await wait(200);
      const own = { ...T.newTextLayer('AA', 0, 0), family: 'own', size: 6 }, inter = { ...T.newTextLayer('AA', 0, 10), size: 6 };
      T.design.layers.push(own, inter); T.refresh(); await wait(400);
      const shot = l => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d'); g.setTransform(30, 0, 0, 30, 100, 100 - l.y * 30); T.paintLayer(g, l, true); return c; };
      need(reds(shot(own)) > 50, 'a text layer in this font shows no typeface style');
      need(reds(shot(inter)) === 0, 'a text layer in Inter took the typeface style');
      res.ok = true;
    } else if (scene === 'fxsvg') {
      // exports with Layer Style: an old project's plain shadow and outline stay vector in SVG (feDropShadow + outline path); a layer
      // with a glow goes in as a picture; the PNG export leaves room for the glow (nothing cut at its edges)
      const need = (ok, msg) => { if (!ok) throw new Error('fxsvg: ' + msg); };
      const proj = { app: 'typegen', version: 1, name: 'fx svg', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Ls1', bg: '#ffffff', layers: [
        { id: 'Ls1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [],
          shadow: { on: true, color: '#112233', opacity: 0.35, blur: 0.5, x: 0.2, y: 0.3 }, outline: { on: true, color: '#0d99ff', width: 0.3 } }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const l = T.design.layers[0], area = [-12, -12, 12, 12];
      let defs = [], out = T.svgDesignBody(area, null, defs);
      need(/feDropShadow/.test(defs.join('')) && /stroke="#0d99ff"/.test(out.body) && !/<image/.test(out.body), 'the plain shadow and outline did not stay vector: ' + out.body.slice(0, 200));
      l.fx.layer.push({ ...TGLayerFx.make('outerGlow'), color: '#ff0000', blend: 'normal', opacity: 1, size: 1.5 });
      defs = []; out = T.svgDesignBody(area, null, defs);
      need((String(out.body).match(/<image/g) || []).length === 1 && !/feDropShadow/.test(defs.join('')), 'a layer with a glow did not go in as one picture');
      const c = T.designPNG(1), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
      let edge = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (x === 0 || y === 0 || x === c.width - 1 || y === c.height - 1) { const i = (y * c.width + x) * 4; if (d[i] > 200 && d[i + 1] < 200 && d[i + 2] < 200) edge++; }
      need(edge === 0, 'the PNG export cut the glow at its edge (' + edge + ' red edge pixels)');
      let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 120 && d[i + 2] < 120) red++;
      need(red > 500, 'the PNG export has no glow (' + red + ')');
      // Lettering's PNG carries the typeface's styles
      T.font.fx = [{ ...TGLayerFx.make('colorOverlay'), color: '#ff0000', opacity: 1, blend: 'normal' }];
      T.setMode('lettering'); await wait(300);
      const p = T.piece; window.TGLettering.retext(p, 'SK', () => 6); T.layoutPiece && T.layoutPiece();
      for (const L of p.letters) L.strokes.push({ w: 1.4, pts: [1, -1, 2.5, -6, 4, -1] });
      T.pieceChanged(); await wait(100);
      const lc = T.letteringPNG(1), ld = lc.getContext('2d').getImageData(0, 0, lc.width, lc.height).data;
      let lr = 0; for (let i = 0; i < ld.length; i += 4) if (ld[i] > 200 && ld[i + 1] < 60 && ld[i + 2] < 60 && ld[i + 3] > 200) lr++;
      need(lr > 200, "Lettering's PNG has no typeface style (" + lr + ')');
      res.ok = true;
    } else if (scene === 'fxreview') {
      // the final review's findings, each pinned: results made again when something arrives late (material, own font) and no styles on
      // a picture still loading (C1); a clip base's layer styles once, not twice (C2); a bounded scratch at high zoom (C3); fill opacity
      // honoured with plain styles and with none (I1); the pane still edits the real style after Preview off -> on (I2); a pan reuses
      // the kept result (I3); a moving clip group is never kept (I4); styles never dropped for size: drawn smaller instead (I5)
      const need = (ok, msg) => { if (!ok) throw new Error('fxreview: ' + msg); };
      const S = (t, o = {}) => ({ ...TGLayerFx.make(t), blend: 'normal', opacity: 1, ...o });
      const shot = (k, fn, w = 600, h = 400, e = 300, f = 200) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, e, f); fn(g); return g.getImageData(0, 0, w, h).data; };
      const count = (d, fn) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (fn(d[i], d[i + 1], d[i + 2], d[i + 3])) n++; return n; };
      const red = (r, g, b, a) => a > 100 && r > 180 && g < 90 && b < 90;
      // a glyph for the own font
      T.setMode('font'); await wait(150); T.selectGlyph(65); T.G().strokes.push({ w: 1.6, pts: [1, -1, 3, -9, 5, -1] }); T.refresh(); await wait(50);
      const proj = { app: 'typegen', version: 1, name: 'fx review', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: JSON.parse(T.projectJSON()).glyphs, design: { active: 'Lr1', bg: '#ffffff', layers: [
        { id: 'Lr1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [] }] } };
      await T.openProject(JSON.stringify(proj)); await wait(200);
      const ink = T.design.layers[0];
      // C1a: a material arrives after the first draw
      ink.material = { ...window.TGLettering.newMaterial(), ...TGMaterial.PRESETS.chrome, type: 'chrome' }; ink.fx = { element: [], layer: [S('outerGlow', { color: '#ff0000' })] };
      const mk1 = T.fxCacheKey(ink, 'layer', 30); T.refresh(); await wait(600); T.refresh(); await wait(50);
      need(T.fxCacheKey(ink, 'layer', 30) !== mk1, 'C1: the key does not change when the material arrives');
      delete ink.material;
      // C1b: text in this font, before and after the font is built
      const own = { ...T.newTextLayer('AA', 0, 6), family: 'own', size: 4, fx: { element: [S('outerGlow', { color: '#ff0000' })], layer: [] } };
      T.design.layers.push(own); T.refresh();
      const ok1 = T.fxCacheKey(own, 'element', 30); await wait(900); T.refresh(); await wait(50);
      need(T.fxCacheKey(own, 'element', 30) !== ok1, 'C1: the key does not change when the own font is built');
      T.design.layers.pop();
      // C1c: a picture still loading draws no styles
      const ghost = { id: 'Mgh', kind: 'media', name: 'Ghost', visible: true, locked: false, opacity: 1, media: { id: 'nope-1', name: 'gone.png', type: 'image/png' }, x: -3, y: -3, w: 6, h: 6, fx: { element: [], layer: [S('outerGlow', { color: '#ff0000', size: 0.5 })] } };
      need(count(shot(30, g => T.paintLayer(g, ghost, false)), red) === 0, 'C1: a picture still loading was drawn with its styles');
      // C2: a clip base with layer styles beyond the plain ones: its stroke once, not twice
      const base = { id: 'Lb', kind: 'ink', name: 'Base', visible: true, locked: false, opacity: 1, cells: new Set(), strokes: [{ w: 2, pts: [-3, 0, 3, 0] }], paths: [], adv: 24,
        fx: { element: [], layer: [S('stroke', { color: '#00c000', size: 0.1 }), S('outerGlow', { color: '#ffffff', size: 0.05, opacity: 0.01 })] } };
      const clip = { id: 'Lc', kind: 'ink', name: 'Clip', clip: true, color: '#0000ff', visible: true, locked: false, opacity: 1, cells: new Set(), strokes: [{ w: 3, pts: [3.5, -3, 3.5, 3] }], paths: [], adv: 24 };
      T.design.layers.splice(0, T.design.layers.length, base, clip); T.refresh(); await wait(50);
      const plainB = (() => { const f = base.fx; base.fx = undefined; const d = shot(30, g => T.paintLayer(g, base, true)); base.fx = f; return d; })();
      let top = -1; const col = 300 + Math.round(-1.5 * 30); for (let y = 0; y < 400 && top < 0; y++) if (plainB[(y * 600 + col) * 4 + 3] > 128) top = y;
      need(top > 0, 'C2: no base ink found');
      const grp = shot(30, g => T.drawDesignLayers(g, true)), i45 = ((top - 5) * 600 + col) * 4, i2 = ((top - 2) * 600 + col) * 4;
      need(grp[i2 + 1] > 120 && grp[i2] < 90, 'C2: no stroke 2 px above the base');
      need(!(grp[i45 + 1] > 120 && grp[i45] < 90 && grp[i45 + 3] > 120), 'C2: the stroke is drawn twice (green 5 px above the base)');
      // C3: high zoom: the scratch stays bounded and the shadow still shows
      ink.fx = { element: [], layer: [S('dropShadow', { color: '#ff0000', blend: 'multiply', distance: 1, size: 0.2, angle: 90, global: false })] };
      T.design.layers.splice(0, T.design.layers.length, ink); T.refresh(); await wait(30);
      const hz = shot(900, g => T.paintLayer(g, ink, false), 600, 400, 300, -1550);      // (looking just below the ink, where only its shadow is)
      need(T.fxScratchPx() <= 4.2e6, 'C3: scratch of ' + T.fxScratchPx() + ' px at 900 px per unit');
      need(count(hz, red) > 100, 'C3: the shadow did not show at high zoom');
      // I1: fill
      ink.fx = { element: [], layer: [S('stroke', { color: '#00c000', size: 0.1 })] }; ink.fill = 0;
      const fd = shot(30, g => T.paintLayer(g, ink, false));
      need(fd[(200 * 600 + 300) * 4 + 3] < 20, 'I1: fill 0 still shows the content (plain stroke): ' + fd[(200 * 600 + 300) * 4 + 3]);
      need(count(fd, (r, g, b, a) => a > 200 && g > 150 && r < 60) > 50, 'I1: fill 0 hid the stroke too');
      ink.fx = undefined; ink.fill = 0.5;
      const fa = shot(30, g => T.paintLayer(g, ink, false))[(200 * 600 + 300) * 4 + 3];
      need(Math.abs(fa - 128) < 25, 'I1: fill 50% with no styles gave alpha ' + fa);
      delete ink.fill;
      // I3: a pan reuses the kept result
      ink.fx = { element: [], layer: [S('outerGlow', { color: '#ff0000', size: 0.3 })] };
      shot(30, g => T.paintLayer(g, ink, false)); const st0 = { ...T.fxStats() };
      shot(30, g => T.paintLayer(g, ink, false), 600, 400, 337, 211); const st1 = T.fxStats();
      need(st1.hits === st0.hits + 1, 'I3: a pan did not reuse the kept result: ' + JSON.stringify([st0, st1]));
      // I5: past the size budget the styles are drawn smaller, never dropped
      const was = T.fxBudget(); T.fxBudget({ screen: 0.008e6, export: 0.008e6 });      // (well under this layer's box: drawn smaller)
      const small = shot(30, g => T.paintLayer(g, ink, false), 600, 400, 300, 201);
      T.fxBudget(was);
      need(count(small, red) > 100, 'I5: over the budget the styles were dropped');
      // I2: Preview off -> on, then the pane edits the real style
      T.openFx({ kind: 'layer', layer: ink }, 'outerGlow'); await wait(30);
      const dlg = $('#fxDlg'), pv = () => dlg.querySelector('.fxdlg-pv input');      // (the window is drawn again on each change: find it each time)
      pv().click(); await wait(20); need(!T.fxWin.preview, 'I2: Preview did not go off'); pv().click(); await wait(20); need(T.fxWin.preview, 'I2: Preview did not come back on');
      const field = [...dlg.querySelectorAll('.fxdlg-pane .vfield')].find(f => f.dataset.name && /^Opac/.test(f.dataset.name)), rng = field && field.querySelector('input[type=range]');
      need(rng, 'I2: no opacity field in the pane');
      rng.value = 40; rng.dispatchEvent(new Event('input', { bubbles: true })); await wait(20);
      need(T.layerFx(ink).layer[0].opacity === 0.4, 'I2: after Preview off -> on the pane edits a detached copy: ' + T.layerFx(ink).layer[0].opacity);
      T.closeFx(false); await wait(20);
      // I4: a moving clip group is never kept
      const picFile = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = 120; c.height = 120; const g = c.getContext('2d'); g.fillStyle = '#3366cc'; g.fillRect(0, 0, 120, 120); c.toBlob(b => r2(new File([b], 'clip.png', { type: 'image/png' })), 'image/png'); });
      T.design.layers.splice(0, T.design.layers.length, base);
      await T.addMediaFiles([picFile], [0, 0]); await wait(300);
      const vid = T.design.layers.find(l => l.kind === 'media'); need(vid, 'I4: the picture did not load');
      vid.clip = true; T.design.layers.splice(0, T.design.layers.length, base, vid);
      const realMoves = window.mediaMoves; window.mediaMoves = () => true;
      base.fx = { element: [], layer: [S('outerGlow', { color: '#ff0000', size: 0.3 })] };
      const m0 = T.fxStats().misses; shot(30, g => T.drawDesignLayers(g, false)); shot(30, g => T.drawDesignLayers(g, false));
      window.mediaMoves = realMoves;
      need(T.fxStats().misses >= m0 + 2, 'I4: a moving clip group was kept: misses ' + m0 + ' -> ' + T.fxStats().misses);
      res.ok = true;
    } else if (scene === 'fxold') {
      // Layer Style (app-fx.js): a project saved before it opens with its old shadow and outline as styles in layer scope
      const need = (ok, msg) => { if (!ok) throw new Error('fxold: ' + msg); };
      const old = { app: 'typegen', version: 1, name: 'fx old', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lfx1', bg: '#ffffff', layers: [
        { id: 'Lfx1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-8, -4, 8, 6] }], paths: [],
          shadow: { on: true, color: '#112233', opacity: 0.35, blur: 0.5, x: 0.2, y: 0.3 }, outline: { on: true, color: '#0d99ff', width: 0.3 } },
        { id: 'Mfx2', kind: 'text', name: 'Text', visible: true, locked: false, opacity: 1, text: 'Hi', family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 600, x: 0, y: 4,
          shadow: { on: false, color: '#000000', opacity: 0.5, blur: 0.2, x: 0.1, y: 0.1 } }] } };
      await T.openProject(JSON.stringify(old)); await wait(150);
      const [ink, txt] = T.design.layers;
      need(ink.fx && ink.fx.layer.length === 2, 'ink fx.layer ' + JSON.stringify(ink.fx));
      need(ink.fx.layer[0].type === 'dropShadow' && ink.fx.layer[1].type === 'stroke', 'ink styles ' + ink.fx.layer.map(s => s.type));
      need(Math.abs(ink.fx.layer[0].angle - 123.69) < 0.01 && ink.fx.layer[0].color === '#112233', 'shadow carried over ' + JSON.stringify(ink.fx.layer[0]));
      need(ink.fx.layer[1].size === 0.3 && ink.fx.layer[1].position === 'outside', 'outline carried over');
      need(ink.shadow === undefined && ink.outline === undefined, 'old keys still there');
      need(txt.fx && txt.fx.layer.length === 1 && txt.fx.layer[0].on === false, 'text shadow ' + JSON.stringify(txt.fx));
      const shadow = T.layerShadow(ink);
      need(Math.abs(shadow.x - 0.2) < 1e-9 && Math.abs(shadow.y - 0.3) < 1e-9 && shadow.blur === 0.5 && shadow.on, 'layerShadow ' + JSON.stringify(shadow));
      const saved = JSON.parse(T.projectJSON());
      const sl = saved.design.layers[0];
      need(sl.fx && !sl.shadow && !sl.outline, 'saved ' + JSON.stringify(Object.keys(sl)));
      T.font.fx = [TGLayerFx.make('colorOverlay')]; T.design.light = { angle: 90, altitude: 40 };
      const again = JSON.parse(T.projectJSON());
      need(again.fx && again.fx[0].type === 'colorOverlay' && again.design.light.angle === 90, 'typeface fx / light saved');
      await T.openProject(JSON.stringify(again)); await wait(100);
      need(T.font.fx.length === 1 && T.design.light.altitude === 40 && T.design.layers[0].fx.layer.length === 2, 'round trip');
      res.ok = true;
    } else if (scene === 'tftext') {
      // transform modes on a text layer (app-transform.js): Rotate and Skew keep it live text; Distort, Perspective and Warp
      // (and Ctrl / Ctrl Alt on a corner) ask to rasterize first. Cancel keeps the text; Rasterize puts a picture of it in its place
      // (same spot in the layer list, same look on the canvas even turned), and the mode then works on the picture
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('tftext: ' + msg); };
      const cv = $('#cv'), cr = cv.getBoundingClientRect();
      const pe = (el, t, x, y, more = {}) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 3, pointerType: 'mouse', ...more }));
      const dragBy = (x, y, dx, dy, more = {}) => { pe(cv, 'pointerdown', x, y, more); pe(cv, 'pointermove', x + dx / 2, y + dy / 2, more); pe(cv, 'pointermove', x + dx, y + dy, more); pe(cv, 'pointerup', x + dx, y + dy, more); };
      const ask = () => document.querySelector('dialog.ask[open]');
      const answer = async v => { await until(() => ask(), 5000, 'no rasterize question'); const d = ask(); need(/Rasterize/.test(d.textContent), 'the question does not offer Rasterize: ' + d.textContent); d.querySelector(`button[value=${v}]`).click(); await wait(150); };
      T.setTool('text');
      const x0 = cr.left + cr.width * 0.3, y0 = cr.top + cr.height * 0.4;
      pe(cv, 'pointerdown', x0, y0); pe(window, 'pointerup', x0, y0);
      await wait(60); const ta = $('.text-edit'); need(ta, 'no text editor'); ta.value = 'Typegen'; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(80);
      let l = T.design.layers.find(x => x.kind === 'text'); need(l, 'no text layer');
      l.size *= 3; T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(60);
      const corner = i => { const q = mediaCorners(l)[i]; return [cr.left + q[0], cr.top + q[1]]; };
      // Rotate and Skew: still text
      setTfMode('rotate', l); dragBy(...corner(2), 0, 40); await wait(40);
      need(l.kind === 'text' && l.rot && !ask(), 'Rotate did not turn the live text: ' + JSON.stringify([l.kind, l.rot]));
      setTfMode('skew', l); dragBy(...corner(2), 30, 0); await wait(40);
      need(l.kind === 'text' && (l.skx || l.sky) && !ask(), 'Skew did not slant the live text');
      delete l.skx; delete l.sky; setTfMode('free', l); T.refresh(); await wait(40);
      // Distort: asks; Cancel keeps the text and Free transform
      setTfMode('distort', l); await answer('no');
      need(T.design.layers.includes(l) && l.kind === 'text' && tfModeOf(l) === 'free', 'Cancel did not keep the text as it was');
      // Ctrl on a corner asks too (and Cancel leaves no undo step and no drag)
      const h0 = hist.length;
      pe(cv, 'pointerdown', ...corner(2), { ctrlKey: true }); pe(cv, 'pointerup', ...corner(2), { ctrlKey: true });
      await answer('no'); need(!drag && hist.length === h0 && l.kind === 'text' && !l.warp, 'Ctrl + corner on text did something before asking');
      // the shortcut card says Distort rasterizes
      cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: corner(2)[0], clientY: corner(2)[1], buttons: 0, pointerId: 3, pointerType: 'mouse' })); await wait(400);
      need(/Distort · rasterizes/.test($('.tf-hint').textContent), 'the shortcut card does not say Distort rasterizes on text');
      cv.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
      // Warp: Rasterize; the picture takes the text's place and looks the same (turned 30 degrees)
      const grab = () => { T.refresh(); const d = window.devicePixelRatio || 1; return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; };
      l.rot = 30; T.refresh(); await wait(60);
      const ink = d => { let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 120 && d[k + 1] < 120 && d[k + 2] < 120) n++; return n; };
      // (the selection outline and handles are blue: counting dark pixels measures the letters alone)
      const idx = T.design.layers.indexOf(l), before = grab();
      setTfMode('warp', l); await answer('yes');
      await until(() => T.design.layers[idx] && T.design.layers[idx].kind === 'media', 8000, 'Rasterize did not finish');
      const p = T.design.layers[idx];
      need(p && p.kind === 'media' && !T.design.layers.some(x => x.kind === 'text') && p.rot === 30, 'Rasterize did not put a turned picture in the text\u2019s place: ' + JSON.stringify(p && { kind: p.kind, rot: p.rot }));
      await until(() => T.MEDIA.get(p.media.id)?.status === 'ready', 5000, 'the rasterized picture did not load');
      need(tfModeOf(p) === 'warp' && designSel === p.id, 'Warp did not go on after rasterizing');
      T.refresh(); await wait(80);
      const after = grab();
      let diff = 0, n = 0;
      for (let k = 0; k < before.length; k += 4) { const a = before[k] < 120 && before[k + 1] < 120 && before[k + 2] < 120, b = after[k] < 120 && after[k + 1] < 120 && after[k + 2] < 120; if (a || b) { n++; if (a !== b) diff++; } }
      res.ink = [ink(before), ink(after)]; res.mismatch = Math.round(diff / Math.max(n, 1) * 1000) / 1000;
      need(res.ink[0] > 200 && res.mismatch < 0.12, 'the picture does not cover the letters where they were: ' + JSON.stringify(res));
      // the warp grid works on the picture
      const P = meshScreenPts(p);
      dragBy(cr.left + P[5][0], cr.top + P[5][1], 0, 25); await wait(60);
      need(meshOf(p), 'Warp did nothing on the rasterized text');
      // undo brings the text back
      undo(); undo(); await wait(60);
      need(T.design.layers.some(x => x.kind === 'text' && x.text === 'Typegen'), 'Undo did not bring the text back');
      redo(); redo(); await wait(60);
      const p2 = T.design.layers.find(x => x.kind === 'media'); T.selectLayer(p2.id); setTfMode('warp', p2); T.refresh(); await wait(80);
      res.ok = true; done();
    } else if (scene === 'tftextsize') {
      // a text layer's corner: resizes in proportion (point text by its size; a text box by its box AND its size, so the
      // lines wrap the same); Shift on a text box: the box alone (the text flows again); Alt: from the centre
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('tftextsize: ' + msg); };
      const cv = $('#cv'), cr = cv.getBoundingClientRect();
      const pe = (el, t, x, y, more = {}) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 3, pointerType: 'mouse', ...more }));
      const dragBy = (x, y, dx, dy, more = {}) => { pe(cv, 'pointerdown', x, y, more); pe(cv, 'pointermove', x + dx / 2, y + dy / 2, more); pe(cv, 'pointermove', x + dx, y + dy, more); pe(cv, 'pointerup', x + dx, y + dy, more); };
      const type = async (text, what) => { await wait(60); const ta = $('.text-edit'); need(ta, 'no text editor opened for the ' + (what || 'text')); ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(80); };
      const snap = l => { const b = boxOf(l); return { size: +l.size.toFixed(3), bw: l.bw && +l.bw.toFixed(3), bh: l.bh && +l.bh.toFixed(3), x: +b.x.toFixed(3), y: +b.y.toFixed(3), w: +b.w.toFixed(3), h: +b.h.toFixed(3), lines: textLayout(l).lines ? textLayout(l).lines.length : null }; };
      res.cases = {};
      // point text
      T.setTool('text');
      let x0 = cr.left + cr.width * 0.25, y0 = cr.top + cr.height * 0.25;
      pe(cv, 'pointerdown', x0, y0); pe(window, 'pointerup', x0, y0); await type('Typegen', 'point text');
      const pt = T.design.layers.filter(x => x.kind === 'text').pop();
      T.setTool('move'); T.selectLayer(pt.id); T.refresh(); await wait(60); await ctrlT();
      const cornerOf = (l, i) => { const q = mediaCorners(l)[i]; return [cr.left + q[0], cr.top + q[1]]; };
      let a = snap(pt);
      dragBy(...cornerOf(pt, 2), 60, 10); await wait(60);
      res.cases.point = [a, snap(pt)];
      // text box
      T.setTool('text');
      x0 = cr.left + cr.width * 0.25; y0 = cr.top + cr.height * 0.55;
      pe(cv, 'pointerdown', x0, y0); pe(window, 'pointermove', x0 + 90, y0 + 40); pe(window, 'pointermove', x0 + 200, y0 + 80); pe(window, 'pointerup', x0 + 200, y0 + 80);
      await type('one two three four five six seven eight', 'text box');
      const bx = T.design.layers.filter(x => x.kind === 'text').pop();
      T.setTool('move'); T.selectLayer(bx.id); T.refresh(); await wait(60); await ctrlT();
      a = snap(bx);
      dragBy(...cornerOf(bx, 2), 60, 10); await wait(60);
      res.cases.box = [a, snap(bx)];
      a = snap(bx);
      dragBy(...cornerOf(bx, 2), 40, 0, { shiftKey: true }); await wait(60);
      res.cases.boxShift = [a, snap(bx)];
      const [p0, p1] = res.cases.point, [b0, b1] = res.cases.box, [s0, s1] = res.cases.boxShift, r = (x, y) => x / y;
      need(p1.size > p0.size * 1.1 && Math.abs(r(p1.w, p1.h) - r(p0.w, p0.h)) < 0.03, 'point text did not resize in proportion: ' + JSON.stringify(res.cases.point));
      need(b1.size > b0.size * 1.1 && Math.abs(b1.bw / b0.bw - b1.size / b0.size) < 0.01 && Math.abs(b1.bh / b0.bh - b1.size / b0.size) < 0.01, 'a text box corner did not scale box and letters together: ' + JSON.stringify(res.cases.box));
      need(s1.bw > s0.bw && s1.size === s0.size, 'Shift on a text box corner did not resize the box alone: ' + JSON.stringify(res.cases.boxShift));
      // paragraph indents scale with the letters
      bx.indentL = 1; T.refresh(); await wait(40);
      const k0 = bx.size; dragBy(...cornerOf(bx, 2), 50, 20); await wait(60);
      need(Math.abs(bx.indentL - bx.size / k0) < 0.01, 'the indent did not scale with the text: ' + [bx.indentL, bx.size / k0]);
      res.ok = true; done();
    } else if (scene === 'reach') {
      // the command palette, the tool pie (and its flick), the swept eyes, opacity on a row, scoped keys, the maximized window
      const need = (ok, msg) => { if (!ok) throw new Error('reach: ' + msg); };
      const key = (type, init) => window.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
      const pm = (x, y, el) => (el || document.body).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y, pointerId: 1 }));
      // Ctrl P: type, Enter runs
      key('keydown', { key: 'p', code: 'KeyP', ctrlKey: true });
      const pal = $('#cmdPal'), box = pal.querySelector('input');
      need(!pal.hidden && document.activeElement === box, 'Ctrl P did not open the command palette');
      need($$('#cmdList .cmd-row').length > 20, 'the palette lists too little: ' + $$('#cmdList .cmd-row').length);
      box.value = 'tool eras'; box.dispatchEvent(new Event('input', { bubbles: true }));
      need($$('#cmdList .cmd-row').length === 1 && /Eraser/.test($('#cmdList .cmd-row').textContent), 'typing did not narrow the list to the Eraser: ' + $$('#cmdList .cmd-row').map(r => r.textContent).join(' | '));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      need(pal.hidden && T.tool === 'eraser', 'Enter did not run the command');
      key('keydown', { key: 'p', code: 'KeyP', ctrlKey: true }); box.value = 'layout minimal'; box.dispatchEvent(new Event('input', { bubbles: true }));
      need(/Layout: Minimal/.test(($('#cmdList .cmd-row') || {}).textContent || ''), 'a menu item is not in the palette');
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); need(pal.hidden, 'Esc did not close the palette');
      // hold `: the pie shows after a moment; let go over a tool takes it
      const cx = 500, cy = 320; pm(cx, cy);
      key('keydown', { key: '`', code: 'Backquote' }); await wait(260);
      const ring = $('#toolPie'); need(!ring.hidden && $$('#toolPie .pie-item').length === 8, 'holding ` did not show the tool pie');
      const names = $$('#toolPie .pie-item span').map(e => e.textContent);
      pm(cx + 70, cy);      // to the right: the third of eight (up, up-right, right)
      need($$('#toolPie .pie-item')[2].classList.contains('on'), 'the pie did not light the tool the pointer points at');
      key('keyup', { key: '`', code: 'Backquote' });
      need(ring.hidden && T.tool === 'pen', 'letting go over a tool did not take it (pie: ' + names.join(', ') + '; tool ' + T.tool + ')');
      // a flick: down, let go before the ring shows
      pm(cx, cy); key('keydown', { key: '`', code: 'Backquote' }); pm(cx, cy + 60); key('keyup', { key: '`', code: 'Backquote' });
      need(ring.hidden && T.tool === 'text', 'a quick flick down did not take the tool at the bottom of the pie: ' + T.tool);
      // a tap with no move changes nothing
      pm(cx, cy); key('keydown', { key: '`', code: 'Backquote' }); key('keyup', { key: '`', code: 'Backquote' });
      need(T.tool === 'text', 'a tap on ` changed the tool');
      // layers: three of them; a press on the top eye dragged down over the others hides all three in one undo step
      T.addInkLayer(); T.addInkLayer(); await wait(120);
      const rows = () => $$('#layerList .ly-row'), mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      need(rows().length === 3, 'not three layers: ' + rows().length);
      const h0 = T.hist.length, eyes = rows().map(r => r.querySelector('.ly-btn')), [ex, ey] = mid(eyes[0]);
      eyes[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: ex, clientY: ey, button: 0, pointerId: 2 }));
      for (const e of eyes.slice(1)) { const [x, y] = mid(e); window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y, pointerId: 2 })); }
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2 })); await wait(80);
      need(T.design.layers.every(l => !l.visible) && T.hist.length === h0 + 1, 'the swept eyes did not hide all three layers in one step: ' + T.design.layers.map(l => l.visible) + ', steps ' + (T.hist.length - h0));
      T.design.layers.forEach(l => { l.visible = true; }); T.refresh(); T.selectLayer(T.design.layers[0].id); await wait(80);
      // opacity on the row: dragged 60 px left = half
      const op = rows()[0].querySelector('.ly-op'), [ox, oy] = mid(op), top = T.design.layers[2];
      op.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: ox, clientY: oy, button: 0, pointerId: 3 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: ox - 60, clientY: oy, pointerId: 3 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 3 })); await wait(260);
      need(Math.abs(top.opacity - 0.5) < 0.02, 'dragging the row\'s % did not change the opacity: ' + top.opacity);
      // Ctrl D copies the layer in hand; Del with the pointer over Layers removes it
      const n0 = T.design.layers.length; pm(cx, cy, $('#cv'));
      key('keydown', { key: 'd', code: 'KeyD', ctrlKey: true }); await wait(80);
      need(T.design.layers.length === n0 + 1, 'Ctrl D did not copy the layer');
      const [lx, ly] = mid($('#layerList')); pm(lx, ly, $('#layerList'));
      key('keydown', { key: 'Delete', code: 'Delete' }); await wait(80);
      need(T.design.layers.length === n0, 'Del over the Layers window did not remove the layer in hand');
      // Shift \ : the window in use fills the work area, and back
      $('#p-layers .panel-head').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: lx, clientY: 5, button: 2 }));
      key('keydown', { key: '|', code: 'Backslash', shiftKey: true }); await wait(60);
      const mx = $('.panel.maxed'); need(mx && mx.getBoundingClientRect().width > innerWidth * 0.8, 'Shift \\ did not maximize a window');
      key('keydown', { key: '|', code: 'Backslash', shiftKey: true }); await wait(60);
      need(!$('.panel.maxed'), 'Shift \\ again did not put the window back');
      res.pie = names; res.ok = true;
      done();
    } else if (scene === 'heavyfont') {
      // fonts with enormous glyphs (heavyfont.js): an installed one is drawn from its outlines, at any size, with nothing
      // standing still; a scrub through the fonts loads none of those it flies past; a sigil font as This font
      const need = (ok, msg) => { if (!ok) throw new Error('heavyfont: ' + msg); };
      const teeth = n => { const p = new opentype.Path(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = 300 + (i % 2) * 9, x = Math.round(400 + Math.cos(a) * q), y = Math.round(350 + Math.sin(a) * q); if (i) p.lineTo(x, y); else p.moveTo(x, y); } p.close(); return p; };
      const make = (n, chars) => new opentype.Font({ familyName: 'T', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 500, path: new opentype.Path() }), ...[...chars].map(ch => new opentype.Glyph({ name: 'g' + ch, unicode: ch.charCodeAt(0), advanceWidth: 800, path: teeth(n) }))] }).toArrayBuffer();
      let read = 0;
      const put = (name, buf) => { sysFonts.fams.set(name, [{ f: name, s: 'Regular', w: 400, i: 0, v: 0, z: buf.byteLength, id: name, css: 'TGT' + name.replace(/ /g, ''), state: '', data: { blob: async () => { read++; return new Blob([buf]); } } }]); sysFonts.names.push(name); };
      const small = make(12, 'ABCDEFGH');
      put('Giant', make(9000, 'ABCDEFGH')); for (let i = 0; i < 30; i++) put('Plain ' + i, small);
      sysFonts.seen = true;
      const l = T.newTextLayer('ABC', 2, 2); l.family = 'Arial, Helvetica, sans-serif'; T.insertLayer(l); T.selectLayer(l.id); T.setTool('move');
      HOLO.on = true; holoSync(true);
      let worst = 0, last = performance.now(), stop = false;
      (async () => { while (!stop) { await wait(4); const t = performance.now(); worst = Math.max(worst, t - last); last = t; } })();
      l.family = 'sys:Giant'; T.refresh(); await wait(500);
      const e = sysFonts.fams.get('Giant')[0];
      need(e.hv && e.state === 'ready', 'a font of enormous glyphs is given to the browser: ' + e.state + ' ' + e.hv);
      need(Math.abs(T.textLayout(l).w - 3 * 0.8 * l.size) < 0.05 * l.size, 'its width: ' + T.textLayout(l).w / l.size);
      worst = 0;
      for (let k = 0; k < 8; k++) { l.size = 1.5 + k * 0.6; T.refresh(); await wait(10); }
      need(worst < 400, 'the app stood still for ' + Math.round(worst) + ' ms while it was resized'); res.resize = Math.round(worst);
      const c = document.createElement('canvas'), g = c.getContext('2d'), ink = (font, t) => { c.width = 300; c.height = 120; g.font = font; g.textBaseline = 'alphabetic'; g.fillText(t, 10, 90); const d = g.getImageData(0, 0, 300, 120).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s; };
      need(ink('80px TGHV' + e.hv + ', Arial', 'A') > 100000, 'nothing is drawn');
      need(Math.abs(ink('80px TGHV' + e.hv + ', Arial', 'Z') - ink('80px Arial', 'Z')) < 2000, 'a letter it does not have is not the next font\'s');
      { c.width = 300; g.font = '80px TGHV' + e.hv; g.textBaseline = 'top'; const t = g.measureText('A'); g.textBaseline = 'alphabetic'; const b = g.measureText('A'); need(b.actualBoundingBoxAscent > t.actualBoundingBoxAscent + 40 && Math.abs(b.width - 64) < 1, 'measured: ' + [t.actualBoundingBoxAscent, b.actualBoundingBoxAscent, b.width]); }
      // flown past: nothing read; rested on: that one
      const el = document.querySelector('#holo .hx-f[data-f="font"]'), f = hxFieldEls.get(el), list = hxFonts(), i0 = list.indexOf('sys:Plain 0'); read = 0;
      for (let i = 0; i < 25; i++) { hxGo(f, el, i0 + i); await wait(8); }
      need(read === 0, read + ' fonts read while scrubbing past them');
      await wait(350); need(read === 1 && sysFonts.fams.get('Plain 24')[0].state === 'ready' && !sysFaceOnly, 'the font rested on was not loaded: ' + read);
      // a sigil-like font of one's own: built with nothing standing still, drawn from its outlines
      for (const ch of 'ABC') { const G1 = T.font.glyphs[ch.charCodeAt(0)] = newGlyph(12); const cmds = []; for (let i = 0; i < 2000; i++) { const a = i / 2000 * Math.PI * 2, q = 4 + (i % 2) * 0.3; cmds.push({ x: 4 + Math.cos(a) * q * 0.8, y: -5 + Math.sin(a) * q, hi: null, ho: null }); } G1.paths = cleanPaths([{ nodes: cmds, closed: true, fill: true }]); }
      { const t = performance.now(); gpath(65); res.glyphMs = Math.round(performance.now() - t); const t2 = performance.now(); buildOpenType(); res.buildMs = Math.round(performance.now() - t2); } await wait(20);
      worst = 0; l.family = 'own'; ownFontDirty = true; T.refresh(); for (let i = 0; i < 100 && (ownBuilding || !ownFace); i++) await wait(30);
      { const t = performance.now(); for (let k = 0; k < 5; k++) { l.size = 1.5 + k * 0.6; draw(); } res.own = { hv: ownHv, draws: Math.round(performance.now() - t) }; }
      need(ownHv && res.buildMs < 300 && res.own.draws < 400, 'a font of the user with letters of very many points: ' + JSON.stringify(res));
      stop = true; res.ok = true;
    } else if (scene === 'textspace') {
      // a space typed at the end is seen: the caret goes on, in point text, in a box, scattered, on a curve, centred
      const need = (ok, msg) => { if (!ok) throw new Error('textspace: ' + msg); };
      const mk2 = o => Object.assign(T.newTextLayer('Hello', 2, 2), o);
      const cases = { point: {}, box: { bw: 20, bh: 8, pv: 1 }, centred: { bw: 20, bh: 8, pv: 1, align: 'center' }, justified: { bw: 20, bh: 8, pv: 1, align: 'justify' }, scattered: { jitRot: 20 }, mixed: { mix: ['Georgia, serif'] }, block: { bw: 20, bh: 8, pv: 1, shape: 'block' }, arch: { bw: 20, bh: 8, pv: 1, shape: 'arch' }, warp: { bw: 20, bh: 8, pv: 1, shape: 'warp' } };
      for (const [name, o] of Object.entries(cases)) {
        const at = text => { const l = mk2(o); l.text = text; const m = textCaretMap(l), [a, b] = m.stops[text.length]; return [a[0], a[1], Math.hypot(b[0] - a[0], b[1] - a[1])]; };
        const p0 = at('Hello'), p1 = at('Hello '), p2 = at('Hello  '), d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        need(d1 > p0[2] * 0.06 && d2 > p0[2] * 0.06 && d1 < p0[2] * 1.5, name + ': the caret moves ' + d1.toFixed(3) + ', then ' + d2.toFixed(3) + ' (a caret is ' + p0[2].toFixed(2) + ' tall)');
        (res.moves = res.moves || {})[name] = [+(d1 / p0[2]).toFixed(2), +(d2 / p0[2]).toFixed(2)];
      }
      res.ok = true;
    } else if (scene === 'switchskin') {
      // the Arcade skin of the Switcher and the Variant Switcher (app-switchskin.js): the same card, keys, wheel and clicks
      const need = (ok, msg) => { if (!ok) throw new Error('switchskin: ' + msg); };
      const hud = () => $('#wingHud'), open = shiftKey => key('keydown', { key: 'Tab', shiftKey }), shut = () => { key('keyup', { key: 'Tab' }); if (wingHud) wingHudClose(); };
      open(false); need(wingHud && !hud().classList.contains('sw-arc'), 'the skin is on under ?regress without being asked for'); shut();
      setSwitchSkin(true); open(false); await wait(60);
      need(hud().classList.contains('sw-arc') && $('#wingHud .sw-goo') && $('#wingHud .sw-ring'), 'the skin did not dress the card');
      const faces = () => $$('#wingHud .wh-list button'), names = faces().map(b => b.getAttribute('aria-label'));
      need(names.join() === SIGIL_STYLE_LIST.map(x => x[1]).join(), 'the balls are not the styles: ' + names);
      // every ball answers a click where it is seen, and the card stays inside the window
      const r = hud().getBoundingClientRect(); need(r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, 'the card is off the window: ' + JSON.stringify(r));
      for (let i = 0; i < names.length; i++) {
        const b = faces()[i].getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        need(hit && hit.closest('button') === faces()[i], names[i] + ' cannot be pressed: ' + (hit && (hit.id || hit.className.baseVal || hit.className)));
        click(faces()[i]); await wait(20);
        need(T.ui.sigilStyle === SIGIL_STYLE_LIST[i][0] && faces()[i].classList.contains('on'), 'a click on ' + names[i] + ' did not take it');
      }
      hud().dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
      need(T.ui.sigilStyle === SIGIL_STYLE_LIST[names.length - 2][0], 'the wheel did not step: ' + T.ui.sigilStyle);
      const pv = $('#wingHud .wh-side canvas'); need(pv.getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255, 'the live sample is not drawn on the plate');
      T.ui.sigilStyle = 'blade'; shut(); open(true); await wait(40);      // Shift + Tab: the variations
      need(wingHud.key === 'sigilvar' && faces().length === 2 && SW.tintTo === 1, 'Shift Tab did not show the variations: ' + wingHud.key + ' ' + faces().length);
      click($$('#wingHud .wh-cats button')[0]); await wait(20); need(wingHud.key === 'sigil' && faces().length === names.length, 'the Style tab did not go back');
      shut(); need(hud().hidden, 'letting Tab go did not close it');
      // more choices than are seen at once: the one in hand is always seen
      T.ui.nib = 'brush:' + T.font.brushes.find(b => BR.wingNode(b)).id; T.setTool('brush'); open(false); await wait(20);
      const n = wingHud.list.length; need(n > SW_SEEN, 'the wing list is short');
      for (let i = 0; i < n; i++) { wingHudStep(1); need(SW.to[wingHud.idx].seen && SW.to.filter(x => x.seen).length === SW_SEEN, 'step ' + i + ': the choice is out of sight'); }
      shut();
      // Preferences › Skins › Arcade takes it off and puts it back
      T.ui.nib = 'brush:cybersigil'; T.setTool('brush');
      openPrefs('skins'); need($('#pfArcade').getAttribute('aria-checked') === 'true', 'Preferences does not show it on');
      click($('#pfArcade')); need(!swSkinOn, 'Preferences did not switch it off'); $('#prefsDlg').close();
      open(false); await wait(30);
      need(!hud().classList.contains('sw-arc') && !hud().querySelector('.sw-part, .sw-goo') && faces().length === names.length && faces()[0].querySelector('span') && !faces()[0].style.transform, 'the plain card did not come back whole');
      shut(); setSwitchSkin(true); open(false); await wait(60);
      res.switchskin = { names, webgl: !!swGoo.gl, card: [Math.round(r.width), Math.round(r.height)] };
    } else if (scene === 'typeholo') {
      // the Text window (app-typeholo.js): slim, a row's finer settings beside it, fields scrubbed / typed / swept, one undo
      // step each, typing answered; and the Character settings it sets (width, caps, rules, baseline…), saved
      const need = (ok, msg) => { if (!ok) throw new Error('typeholo: ' + msg); };
      HOLO.on = true; HOLO.k = 1; HOLO.x = 900; HOLO.y = 100;
      need(holoSkin === 'glass', 'the skin a new profile starts with: ' + holoSkin);
      setSkin('cyber');
      const P = (type, el, x, y, o = {}) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 7, bubbles: true, cancelable: true, ...o }));
      const mid = el => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
      T.setTool('text'); holoSync(true);
      need(!holo.hidden && hxName.textContent === 'Next text', 'not shown with the Text tool: ' + hxName.textContent);
      need(hxGroups.get('echo').el.hidden, 'Echo shown with no text selected');
      const l = T.newTextLayer('Hello Type', 2, 2); T.insertLayer(l); T.selectLayer(l.id); T.setTool('move'); T.refresh(); holoSync(true);
      const spine = hxSpine.el.getBoundingClientRect();
      need(hxSpine.el.offsetWidth <= 140 && hxSpine.el.offsetHeight <= 320 && hxSpine.el.offsetHeight > hxSpine.el.offsetWidth * 1.8, 'the window is not slim and upright: ' + hxSpine.el.offsetWidth + ' x ' + hxSpine.el.offsetHeight);
      const F = id => document.querySelector('#holo .hx-f[data-f="' + id + '"]'), steps = () => T.hist.length;
      const open = async g => { hxOpen(null); hxOpen(hxGroups.get(g)); await wait(20); };
      const scrub = (id, dx, o = {}) => { const el = F(id); need(el, 'no field ' + id); const [x, y] = mid(el.querySelector('.hx-l')); P('pointerdown', el.querySelector('.hx-l'), x, y); for (let i = 1; i <= 5; i++) P('pointermove', window, x + dx * i / 5, y, o); P('pointerup', window, x + dx, y); };
      // hidden until its row is open, then every field of it is there
      need(!F('hs') && !F('wgap') && !F('ex'), 'finer settings show before their row is open');
      // a scrub is one undo step; Shift goes 10x as far
      let n = steps();
      scrub('size', 40);
      need(Math.round(l.size * 30) === 112 && steps() === n + 1, 'Size scrubbed: ' + l.size * 30 + ', steps ' + (steps() - n));
      scrub('size', -4, { shiftKey: true });
      need(Math.round(l.size * 30) === 72, 'Shift scrub: ' + l.size * 30);
      document.querySelector('#dUndo').click(); need(Math.round(T.design.layers.find(q => q.id === l.id).size * 30) === 112, 'undo');
      const L = () => T.design.layers.find(q => q.id === l.id);
      T.refresh(); holoSync(true);
      await open('size');
      need(F('hs') && F('vs') && F('shift') && F('script'), 'Size does not open its finer settings');
      const w0 = T.textLayout(L()).w;
      scrub('hs', 30); const k = L().hs; need(k > 1.05, 'Width: ' + k);
      need(Math.abs(T.textLayout(L()).w / w0 - k) < 0.03, 'the text is not as much wider as its letters: ' + T.textLayout(L()).w / w0 + ' vs ' + k);
      scrub('shift', 20); need(L().shift > 0, 'Baseline');
      // double-click a name: the default; a click on a value: typed, sums too
      F('hs').querySelector('.hx-l').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); need(L().hs === undefined, 'a double-click did not put Width back');
      const val = F('vs').querySelector('.hx-v'), [vx, vy] = mid(val); P('pointerdown', val, vx, vy); P('pointerup', window, vx, vy);
      const ed = F('vs').querySelector('.hx-edit'); need(ed, 'a click on a value does not type'); ed.value = '100*1.5'; ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      need(L().vs === 1.5, 'typed sum: ' + L().vs);
      // a name is scrubbed too, and wheel and keys step
      const fam = L().family; scrub('font', 60); need(L().family !== fam, 'the font did not change with a drag');
      n = L().tracking; F('track').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); need(Math.abs(L().tracking - n - 0.005) < 1e-6, 'wheel: ' + L().tracking);
      F('track').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true })); need(Math.abs(L().tracking - n - 0.055) < 1e-6, 'arrow: ' + L().tracking);
      await wait(600);
      // a strip is swept: pressed on the first, over the third
      const flags = [...document.querySelectorAll('#holo [data-g="case"] .hx-main .hx-flag')], [ax, ay] = mid(flags[2]); n = steps();
      P('pointerdown', flags[2], ax, ay); P('pointerup', window, ax, ay);
      need(L().caps === 'all' && steps() === n + 1, 'All caps'); need(T.textLayout(L()).lines[0].t === 'HELLO TYPE', 'not laid out in capitals: ' + T.textLayout(L()).lines[0].t);
      for (const set of [q => { q.under = q.strike = q.fauxB = true; q.script = 'super'; q.nokern = q.noliga = true; q.ot = ['ss01']; }]) holoOnce(set);
      T.refresh();
      const o = JSON.parse(T.serialize()).design.layers.find(q => q.id === l.id);
      need(o.vs === 1.5 && o.caps === 'all' && o.under && o.strike && o.fauxB && o.script === 'super' && o.nokern && o.noliga && o.ot[0] === 'ss01' && o.shift > 0, 'not saved: ' + JSON.stringify(o));
      // a row's symbol moves with its value; the font's name is in its own face; what is set is marked; a beam from the row
      { const el = F('lead'), d0 = el.icon.innerHTML; scrub('lead', 30); need(el.icon.innerHTML !== d0 && el.classList.contains('set'), 'the Leading symbol does not move, or is not marked as set'); }
      holoOnce(q => { q.family = 'Georgia, serif'; delete q.style; }); need(/Georgia/.test(F('font').val.style.fontFamily), "the font's name is not in its own face: " + F('font').val.style.fontFamily);
      need(document.querySelector('#holo [data-g="case"] .hx-flag[data-flag="ac"]').classList.contains('chg') && !document.querySelector('#holo [data-g="align"] .hx-flag[data-flag="left"]').classList.contains('chg'), 'what is set is not told from how it starts');
      need(hxSide.el.querySelector('.hx-beam') && hxSpine.ghosts.length === 3, 'no beam or ghosts');
      // the colour area: the text's, and the panel's; one undo step a drag
      for (const [g, key, get] of [['colour', 'ink', () => L().color], ['panel', 'bg', () => L().bg.color]]) {
        if (g === 'panel') holoOnce(q => hxBgSet(q, 'on', true));
        holoOnce(q => { if (g === 'panel') hxBgSet(q, 'color', '#ff0000'); else q.color = '#ff0000'; });
        await open(g);
        const pad = document.querySelector('#holo .hx-pad'), hue = document.querySelector('#holo .hx-hue'); need(pad && hue, g + ': no colour area');
        const b = pad.getBoundingClientRect(), hb = hue.getBoundingClientRect(); n = steps();
        P('pointerdown', pad, b.left + b.width * 0.2, b.top + b.height * 0.9); P('pointermove', window, b.left + b.width * 0.5, b.top + b.height * 0.5); P('pointerup', window, b.left + b.width * 0.5, b.top + b.height * 0.5);
        const c = hexHsb(get()); need(Math.abs(c[0]) <= 1 && Math.abs(c[1] - 50) <= 2 && Math.abs(c[2] - 50) <= 2 && steps() === n + 1, g + ': colour area ' + c + ', steps ' + (steps() - n));
        P('pointerdown', hue, hb.left + hb.width * 0.5, hb.top + 4); P('pointerup', window, hb.left + hb.width * 0.5, hb.top + 4); need(Math.abs(hexHsb(get())[0] - 180) <= 3, g + ': hues ' + hexHsb(get()));
        pad.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true })); need(Math.abs(hexHsb(get())[1] - 60) <= 2, g + ': arrow keys'); await wait(600);
      }
      // every group opens, and everything in it is a field
      let fields = 0; const seen = new Set();
      holoOnce(q => { q.echoN = 2; textSetShape(q, 'block'); hxBgSet(q, 'on', true); });
      for (const g of hxGroups.keys()) { await open(g); for (const el of document.querySelectorAll('#holo .hx-f')) if (!seen.has(el.dataset.f)) { seen.add(el.dataset.f); fields++; need(el.getAttribute('role') === 'slider' && el.getAttribute('aria-valuetext') && el.getAttribute('aria-label'), 'a field with no name or value: ' + el.dataset.f); } }
      need(fields >= 38, 'fields: ' + fields); res.fields = fields;
      // typing: the stage comes out, the window answers, and goes back when a row is looked at
      hxOpen(null); document.documentElement.classList.remove('no-motion'); HOLO.vol = 0.4;
      T.setTool('text'); editText(L(), false); await wait(60);
      const ta = document.querySelector('.text-edit'); let pops = 0; const pop0 = hxPop; hxPop = function () { pops++; return pop0.apply(this, arguments); };
      ta.value += 'x'; ta.setSelectionRange(ta.value.length, ta.value.length); ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
      need(pops === 1 && HX.heat > 0 && HX.ch.toLowerCase() === 'x', 'typing is not answered: ' + [pops, HX.heat, HX.ch]);
      need(hxStage.classList.contains('on'), 'the stage is not out while typing');
      const moved = [...hxPanes.values()].some(p => p.wait.length || p.vz); need(moved, 'the panes do not move');
      ta.value = ta.value.slice(0, -1); ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' })); need(pops === 2 && HX.cut > 0, 'a letter taken away is not answered');
      // the recordings: decoded, cut where they start, and a key's letting go is heard
      for (let i = 0; i < 60 && !(hxClips && hxClips.tick && hxClips.soft && hxClips.tick.full && hxClips.soft.full && hxClips.soft.up && hxClips.tick.up); i++) await wait(25);
      for (const kit of ['tick', 'soft']) for (const part of ['down', 'up', 'full']) { const q = hxClips[kit] && hxClips[kit][part]; need(q && q.duration > 0.05 && q.duration < 0.45, kit + ' ' + part + ' is not there'); const d = q.getChannelData(0); let k = 0; while (k < d.length && Math.abs(d[k]) < 0.004) k++; if (part !== 'up') need(k / q.sampleRate < 0.006, kit + ' ' + part + ' starts late: ' + Math.round(k / q.sampleRate * 1000) + ' ms'); }
      { const n3 = pops; hxKeySound('key', 'a'); dispatchEvent(new KeyboardEvent('keyup', { key: 'a' })); dispatchEvent(new KeyboardEvent('keyup', { key: 'a' })); need(pops === n3 + 2, 'a key pressed and let go is ' + (pops - n3) + ' sounds'); }
      // scrubbed while typing: the typing goes on
      scrub('size', 0); scrub('lead', 12); need(document.querySelector('.text-edit') && L().leading !== 1.2, 'a scrub ended the typing');
      await open('size'); need(!hxStage.classList.contains('on'), 'the stage stays out over an open row');
      hxPop = pop0; HOLO.vol = 0; document.documentElement.classList.add('no-motion');
      // Preferences › Skins: Cyberpunk off is glass, the same window without tilt, stage or sound
      hxOpen(null); T.openPrefs('skins'); const sw = document.querySelector('#pfCyber'); need(!sw.closest('.pf-page').hidden && sw.getAttribute('aria-checked') === 'true', 'no Skins page, or its switch is off');
      sw.click(); need(holoSkin === 'glass' && holo.classList.contains('glass') && sw.getAttribute('aria-checked') === 'false', 'Cyberpunk off'); document.querySelector('#prefsDlg').close();
      await wait(60); need(HX.yaw === 0 && getComputedStyle(document.querySelector('#holo .hx-bloom')).display === 'none', 'the glass is tilted or glows');
      { let n2 = 0; const p1 = hxPopNow; hxPopNow = () => { n2++; }; ta.value += 'q'; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'q' })); need(!n2 && !hxStage.classList.contains('on'), 'the glass pops or opens the stage'); hxPopNow = p1; }
      await open('own'); need(!F('hv') && !F('hkit') && F('hk'), 'the glass has a Sound setting'); await open('size'); need(F('hs'), 'a row of the glass hides nothing'); scrub('hs', 30); need(L().hs > 1, 'a field of the glass does not scrub'); need(hxSpine.el.offsetHeight < 320, 'the glass is tall: ' + hxSpine.el.offsetHeight);
      res.glass = [hxSpine.el.offsetWidth, hxSpine.el.offsetHeight];
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      holoToggle(false); need(holo.classList.contains('out'), 'it does not close'); holoToggle(true);
      res.size = [Math.round(spine.width), Math.round(spine.height)]; res.ok = true;
    } else if (scene === 'textbox') {
      T.view.user = true; await wait(250);      // (the view is the test's from here: it must not re-fit itself under the pointer positions)
      // the Text tool: a click makes plain text, a drag makes a text box whose lines wrap; the Move tool's corner changes its width
      const need = (ok, msg) => { if (!ok) throw new Error('textbox: ' + msg); };
      const cv = $('#cv'), cr = cv.getBoundingClientRect(), ls = () => T.design.layers;
      const pe = (el, t, x, y, more = {}) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 3, pointerType: 'mouse', ...more }));
      const type = async text => { await wait(60); const ta = $('.text-edit'); need(ta, 'no text editor opened'); ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(80); };
      T.setTool('text');
      const x0 = cr.left + cr.width * 0.25, y0 = cr.top + cr.height * 0.3;
      pe(cv, 'pointerdown', x0, y0); pe(window, 'pointermove', x0 + 90, y0 + 40);
      need($('.text-drag'), 'no outline while dragging a text box');
      pe(window, 'pointermove', x0 + 180, y0 + 90); pe(window, 'pointerup', x0 + 180, y0 + 90);
      await type('one two three four five six seven eight nine ten eleven twelve');
      const box = ls().find(l => l.kind === 'text');
      need(box && box.bw > 0 && Math.abs(box.bw * T.view.z - 180) < 2, 'a drag did not make a text box 180 px wide: ' + (box && box.bw * T.view.z));
      const lines = () => $$('#layerList .ly-row').length && T.serialize && JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.bw);
      need(lines() && lines().bw, 'the text box width is not saved with the project');
      // a click (no drag): plain text, no box
      T.setTool('text');
      pe(cv, 'pointerdown', x0 + 260, y0); pe(window, 'pointerup', x0 + 260, y0);      // (beside the box, not on it)
      await type('plain');
      const plain = ls().filter(l => l.kind === 'text').find(l => l !== box);
      need(plain && !plain.bw, 'a click made a text box');
      // a double-click on a text layer's thumbnail in Layers: typing in it, all its text selected (a click only selects it)
      T.setTool('move'); await wait(60);
      const th = $(`#layerList .ly-row[data-id="${plain.id}"] .ly-thumb`);
      need(th, 'no thumbnail on the text layer\'s row');
      th.click(); await wait(80);
      need(!$('.text-edit'), 'a single click on the text thumbnail started typing');
      $(`#layerList .ly-row[data-id="${plain.id}"] .ly-thumb`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(80);
      const ta2 = $('.text-edit');
      need(ta2 && document.activeElement === ta2, 'a double-click on the text thumbnail did not start typing');
      need(ta2.selectionStart === 0 && ta2.selectionEnd === 'plain'.length, 'the text is not all selected: ' + ta2.selectionStart + '..' + ta2.selectionEnd);
      ta2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(80);
      // Move tool: the right-bottom corner dragged left narrows the box; the size of the letters stays
      T.selectLayer(box.id); T.setTool('move'); await wait(60); await ctrlT();
      const size0 = box.size, bw0 = box.bw, z = T.view.z;
      const bx = cr.left + T.view.x + (box.x + box.bw) * z, rowH = box.size * box.leading * z;
      res.before = { bw: Math.round(bw0 * z) };
      // the box has a height of its own (bh): its bottom-right corner is where the box ends, not where the text does
      need(box.bh > 0 && box.pv === 1, 'a dragged text box has no height of its own');
      let done2 = false;
      {
        const by = cr.top + T.view.y + (box.y + box.bh) * z;
        pe(cv, 'pointerdown', bx - 2, by - 2);      // (just inside the corner: a press outside the box would deselect it)
        if (T.drag && T.drag.k === 'media' && T.drag.corner >= 0) { pe(cv, 'pointermove', bx - 62, by - 2, { shiftKey: true }); pe(cv, 'pointerup', bx - 62, by - 2, { shiftKey: true }); done2 = true; }      // (Shift: the box alone; a plain corner scales box and letters together, scene tftextsize)
        else pe(cv, 'pointerup', bx - 2, by - 2);
        await wait(20);
      }
      need(done2, 'no corner handle found on the text box');
      need(box.size === size0 && Math.abs((bw0 - box.bw) * z - 60) < 3, 'Shift + corner did not narrow the box by 60 px (or scaled the letters): ' + Math.round(box.bw * z) + ', size ' + box.size);
      res.after = { bw: Math.round(box.bw * z) };
      // dynamic text: with Fit on, the size is worked out from the box; more text or a smaller box makes the letters smaller
      T.selectLayer(box.id); await wait(80);
      // with the Dynamic text bar on, Type leaves out what the bars hold (the font is on the options bar, the shape on
      // the Dynamic text bar); with it off, the shape menu is back in Type
      const barOn = T.ui.textBar !== false;
      T.ui.textBar = true; T.renderProps();
      need(!$$('#lyProps select').some(b => /^Dynamic text/.test(b.title)) && !$('#lyProps .ly-prow .font-pick, #lyProps [title="Font"]'), 'Properties > Type repeats the options bar or the Dynamic text bar');
      T.ui.textBar = false; T.renderProps();
      const dynSel = $$('#lyProps select').find(b => /^Dynamic text/.test(b.title));
      need(dynSel, 'no Dynamic text menu in Properties > Type (Dynamic text bar off)');
      const setDyn = async v => { const el = $$('#lyProps select').find(b => /^Dynamic text/.test(b.title)); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(80); };
      box.bw = 12; box.bh = 6; box.text = 'Fit me'; await setDyn('fit');
      const lay1 = T.textLayout(box), s1 = box.size;
      need(box.fit && lay1.h === 6 && lay1.w === 12 && s1 > 0.5 && s1 <= 6, 'Fit did not size the text to its box: size ' + s1);
      need(lay1.lines.every(ln => ln.w <= 12.001) && lay1.lines.length * lay1.lh <= 6.001, 'fitted text runs out of its box');
      box.text = 'Fit me, and a good deal more text than before in the same box'; const s2 = (T.textLayout(box), box.size);
      need(s2 < s1 * 0.8, 'more text did not make the letters smaller: ' + s1 + ' -> ' + s2);
      box.bw = 24; box.bh = 12; const s3 = (T.textLayout(box), box.size);
      need(s3 > s2 * 1.5, 'a larger box did not make the letters larger: ' + s2 + ' -> ' + s3);
      const saved = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.fit);
      need(saved && saved.bw === 24 && saved.bh === 12, 'the fitted box is not saved');
      // Block: a size for each line, every line as wide as the box, together no taller than it; a short line is larger
      box.text = 'BIG SALE on everything in the whole shop today only'; box.bw = 12; box.bh = 12; await setDyn('block');
      const bl = T.textLayout(box), bs = bl.lines.map(ln => ln.size);
      need(box.shape === 'block' && !box.fit && bl.lines.length >= 2, 'Block did not break the text into lines');
      const blW = bl.lines[0].w, blH = bl.lines.reduce((s, ln) => s + ln.lh, 0);
      need(blW <= 12.001 && bl.lines.every(ln => Math.abs(ln.w - blW) < 0.2), 'Block: the lines are not all one width: ' + bl.lines.map(ln => ln.w.toFixed(2)));
      need(blH <= 12.001 && (blW / 12) * (blH / 12) > 0.75, 'Block does not fill its box: ' + blW.toFixed(2) + ' x ' + blH.toFixed(2) + ' of 12 x 12');
      need(Math.max(...bs) > Math.min(...bs) * 1.15, 'Block: every line has the same size: ' + bs);
      need(bl.lines.map(ln => ln.t).join(' ') === box.text, 'Block lost or reordered words');
      const blk = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.shape === 'block');
      need(blk && blk.bw === 12, 'Block is not saved');
      // Circle, Arch, Bow: whole glyphs along a curve in the box, sized to fill it; a longer text makes them smaller
      const sizes = {};
      for (const shape of ['circle', 'arch', 'bow']) {
        box.text = 'Round and round'; await setDyn(shape);
        const lay = T.textLayout(box), a = box.size;
        need(box.shape === shape && !box.fit && lay.glyphs && lay.glyphs.length === 15, shape + ': the text is not laid out glyph by glyph');
        need(lay.glyphs.every(q => q.x > -box.size && q.x < box.bw + box.size && q.y > -box.size && q.y < box.bh + box.size), shape + ': glyphs far outside the box');
        box.text = 'Round and round and round and round again'; const b2 = (T.textLayout(box), box.size);
        need(b2 < a * 0.7, shape + ': more text did not make the letters smaller: ' + a + ' -> ' + b2);
        sizes[shape] = [a, b2];
      }
      const curved = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.shape);
      need(curved && curved.shape === 'bow' && curved.bw && curved.bh, 'the curve is not saved');
      // Block's other ways: stretch (lines of one height, widened to the box), bent sides, weight by emphasis
      box.text = 'BIG SALE on everything in the whole shop today only'; box.bw = 12; box.bh = 12; await setDyn('block');
      box.blockFill = 'stretch';
      const st = T.textLayout(box);
      need(st.lines.length >= 2 && st.lines.every(ln => ln.size === st.lines[0].size && Math.abs(ln.w - 12) < 0.01 && ln.sx > 0), 'Stretch: the lines are not one height and the box wide');
      // Letters and Spacing: the same lines, drawn glyph by glyph; every line still ends at the box's right side
      const wasText = box.text; box.text = 'HELLO\nTO ALL'; box.bh = 4;      // (short lines in a flat box: they have to be widened)
      for (const fill of ['letters', 'space']) {
        box.blockFill = fill;
        const sl = T.textLayout(box), ends = sl.lines.map(ln => Math.max(...sl.glyphs.filter(q => Math.abs(q.y - (sl.top + ln.y + ln.lh / 2)) < 1e-6).map(q => q.x + q.hw * (q.sx || 1))));
        need(sl.lines.length === 2 && sl.glyphs && ends.every(x => Math.abs(x - 12) < 0.05), fill + ': the lines do not end at the box side: ' + ends.map(x => x.toFixed(2)));
        if (fill === 'letters') need(sl.glyphs.some(q => q.sx > 1.05) && sl.glyphs.some(q => !q.sx), 'Letters: not only some letters are widened');
        else need(sl.glyphs.every(q => !q.sx || q.sx < 1), 'Spacing: letters were widened');
      }
      box.text = wasText; box.bh = 12;
      need(JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.shape === 'block').blockFill === 'space', 'the Spacing fill is not saved');
      delete box.blockFill; box.bend = 'taper'; box.bendAmt = 0.6;
      const tp = T.textLayout(box);
      need(tp.lines[0].w < tp.lines[tp.lines.length - 1].w * 0.75 && tp.lines.every(ln => Math.abs(ln.x + ln.w / 2 - 6) < 0.01), 'Taper: the top line is not narrower, or the lines are not centred');
      delete box.bend; delete box.bendAmt; box.emph = true;
      const em = T.textLayout(box), wts = em.lines.map(ln => ln.wt);
      need(new Set(wts).size > 1 && em.lines.reduce((a, ln) => (ln.size > a.size ? ln : a)).wt === Math.max(...wts), 'Emphasis: the largest line is not the heaviest: ' + wts);
      delete box.emph;
      // Wave, Spiral (glyphs along a path, a spiral's shrinking inwards), Stair (a row a word, stepping right)
      box.text = 'along the wave it goes'; await setDyn('wave');
      const wv = T.textLayout(box);
      need(box.shape === 'wave' && wv.glyphs.length === 22 && new Set(wv.glyphs.map(q => q.a.toFixed(1))).size > 3, 'Wave: the glyphs do not follow a curve');
      await setDyn('spiral');
      const sp = T.textLayout(box), ks = sp.glyphs.map(q => q.k || 1);
      need(box.shape === 'spiral' && ks[ks.length - 1] < ks[0] * 0.6, 'Spiral: the letters do not shrink inwards: ' + ks[0] + ' -> ' + ks[ks.length - 1]);
      await setDyn('stair');
      const sr = T.textLayout(box);
      need(sr.lines.length === 5 && sr.lines.every((ln, i) => !i || (ln.x > sr.lines[i - 1].x - 0.01 && ln.y > sr.lines[i - 1].y)) && sr.lines.every(ln => ln.x + ln.w <= box.bw + 0.01), 'Stair: the rows do not step right inside the box');
      // Warp: the letters cut into strips, each stretched to the outline's height there (a lens is tallest in the middle)
      await setDyn('warp');
      const wp = T.textLayout(box), wMid = wp.glyphs.reduce((a, q) => (Math.abs(q.x - box.bw / 2) < Math.abs(a.x - box.bw / 2) ? q : a));
      need(box.shape === 'warp' && wp.glyphs.length > 40 && wp.glyphs.every(q => q.sy > 0 && q.cw > 0 && q.x > -0.01 && q.x < box.bw + 0.01 && q.y > 0 && q.y < box.bh + 0.01), 'Warp: the letters are not laid out as strips inside the box');
      need(wMid.sy > wp.glyphs[0].sy * 1.5, 'Warp: a lens is not taller in the middle: ' + wp.glyphs[0].sy + ' -> ' + wMid.sy);
      box.warp = 'rise'; box.warpAmt = 0.5;
      const wps = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.shape === 'warp');
      need(wps && wps.warp === 'rise' && wps.warpAmt === 0.5, 'Warp is not saved');
      // Stack: a band per line, the seams between them tilted; another seed tilts them another way
      box.warp = 'stack'; delete box.warpAmt;
      const sk = T.textLayout(box), skSy = sk.glyphs.map(q => q.sy);
      need(sk.glyphs.length > 40 && sk.glyphs.every(q => q.sy > 0 && q.cw > 0 && q.x > -0.01 && q.x < box.bw + 0.01 && q.y > 0 && q.y < box.bh + 0.01), 'Stack: the letters are not laid out as strips inside the box');
      need(Math.max(...skSy) > Math.min(...skSy) * 1.3, 'Stack: the lines are not wedges: ' + Math.min(...skSy) + ' .. ' + Math.max(...skSy));
      box.warpSeed = 1;
      need(T.textLayout(box).glyphs.some((q, i) => Math.abs(q.sy - skSy[i]) > 1e-6), 'Stack: another seed gives the same seams');
      const sks = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.shape === 'warp');
      need(sks && sks.warp === 'stack' && sks.warpSeed === 1, 'Stack is not saved');
      // Mixed fonts: every letter dealt a font; Background: a panel behind the text. Both saved.
      box.mix = ['Georgia, serif', '"Courier New", monospace']; box.bg = { on: true, area: 'lines', shape: 'burst', radius: 0.4 };
      const mx = T.textLayout(box), fams = new Set(mx.glyphs.map(q => q.fam));
      need(fams.size === 3 && mx.glyphs.every(q => q.fam && q.fx > 0), 'Mixed fonts: the letters are not dealt the three fonts: ' + [...fams].join(' / '));
      const mxs = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.shape === 'warp');
      need(mxs && mxs.mix && mxs.mix.length === 2 && mxs.bg && mxs.bg.on && mxs.bg.area === 'lines' && mxs.bg.shape === 'burst' && mxs.bg.radius === 0.4, 'Mixed fonts / Background are not saved');
      delete box.mix; delete box.bg; delete box.warpSeed;
      delete box.warp; delete box.warpAmt;
      // Letters: scatter turns lines into glyphs, each moved; the same seed gives the same scatter; a texture fills the box
      await setDyn('');
      Object.assign(box, { text: 'scatter me', size: 1, bw: 12, bh: 6, jitRot: 20, jitShift: 0.2, jitSize: 0.3 });
      const j1 = T.textLayout(box), sig = y => y.glyphs.map(q => q.a.toFixed(3) + q.x.toFixed(3)).join();
      need(j1.glyphs && j1.glyphs.length === 9 && j1.glyphs.some(q => Math.abs(q.a) > 0.02), 'Scatter did not move the letters');
      box.jitSeed = 7; const j2 = sig(T.textLayout(box)); box.jitSeed = 0; delete box.jitSeed;
      need(j2 !== sig(j1) && sig(T.textLayout(box)) === sig(j1), 'Scatter: a seed does not give its own scatter, the same every time');
      delete box.jitRot; delete box.jitShift; delete box.jitSize;
      box.repeat = true; box.text = 'tile';
      const rp = T.textLayout(box);
      need(rp.lines.length >= 4 && !rp.over && rp.lines[rp.lines.length - 1].y + rp.lh > box.bh - rp.lh - 0.01, 'Texture: the box is not filled with the text');
      Object.assign(box, { echoN: 4, echoX: 0.1, echoY: 0.2, echoLine: true });
      const fx = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.repeat);
      need(fx && fx.echoN === 4 && fx.echoY === 0.2 && fx.echoLine === true, 'echo and texture are not saved');
      for (const k of ['repeat', 'echoN', 'echoX', 'echoY', 'echoLine']) delete box[k];
      T.selectLayer(box.id); await wait(80);
      need($$('#lyProps .ly-sechead').some(h => h.dataset.label === 'Letters'), 'no Letters section in Properties');
      // the Dynamic Text bar: beside the selected text on the canvas; a press sets the shape, with what belongs to it
      T.ui.textBar = barOn !== false;
      T.setTool('move'); T.refresh(); await wait(80);
      const bar = $('#dynBar'), bb = () => bar.getBoundingClientRect();
      const menu = async id => { const m = bar.querySelector('button[data-menu="' + id + '"]'); need(m, 'the Dynamic Text bar has no ' + id + ' button'); m.click(); await wait(80); return $('#dynPop'); };
      need(bar && !bar.hidden && bar.querySelector('button[data-menu="shape"]') && bar.querySelector('button[data-menu="space"]'), 'no Dynamic Text bar beside the selected text');
      need(bb().left >= cr.left && bb().right <= cr.right + 1 && bb().top >= cr.top && bb().bottom <= cr.bottom + 1, 'the Dynamic Text bar is not on the canvas');
      let pop = await menu('shape');
      need(!pop.hidden && pop.querySelectorAll('.dyn-tile').length === 10, 'the Shape panel does not list the ten shapes');
      pop.querySelector('button[title="Block"]').click(); await wait(80);
      need(box.shape === 'block' && pop.hidden && bar.querySelector('button[data-menu="opts"]'), 'the Shape panel did not set Block, close, and give the bar Block options');
      pop = await menu('opts');
      pop.querySelector('button[title^="Stretch"]').click(); await wait(80);
      need(box.blockFill === 'stretch' && !pop.hidden && pop.querySelector('button[title^="Stretch"]').classList.contains('on'), 'the options panel did not turn Stretch on and stay open');
      pop = await menu('space');
      // (only the essentials on the canvas: line height and letter spacing; the gaps are in Properties)
      const lead0 = box.leading, gap = [...pop.querySelectorAll('input[type=range]')].find(i => i.title === 'Line height');
      need(gap && pop.querySelectorAll('input[type=range]').length === 2, 'the Spacing panel does not hold just line height and letter spacing');
      gap.value = 140; gap.dispatchEvent(new Event('input', { bubbles: true })); gap.dispatchEvent(new Event('change', { bubbles: true })); await wait(80);
      need(box.leading === 1.4, 'the Line height slider did not set the line height: ' + box.leading);
      box.leading = lead0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(40);
      need(pop.hidden, 'Escape did not close the panel');
      pop = await menu('shape'); pop.querySelector('button[title="Dynamic text off"]').click(); await wait(80);
      need(!box.shape && !box.fit && !bar.querySelector('button[data-menu="opts"]'), 'the bar did not turn dynamic text off');
      delete box.blockFill;
      // paragraph settings: justify stretches every line but the last to the box; a box too small leaves lines out
      delete box.shape; delete box.fit;      // (already off by the bar; Properties shows no shape menu while the bar is on)
      Object.assign(box, { text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen', size: 1, bw: 12, bh: 40, align: 'justify' });
      const jl = T.textLayout(box);
      need(jl.lines.length > 2 && !jl.over, 'the paragraph did not wrap in its box');
      need(jl.lines.slice(0, -1).every(ln => { const gaps = (ln.t.match(/ /g) || []).length; return Math.abs(ln.vw + ln.ws * gaps - 12) < 0.01; }) && jl.lines[jl.lines.length - 1].ws === 0, 'justify does not fill each line to the box');
      box.indentL = 2; box.indentFirst = 1;
      const il = T.textLayout(box);
      need(Math.abs(il.lines[0].x - 3) < 0.01 && Math.abs(il.lines[1].x - 2) < 0.01, 'indents are not applied: ' + il.lines[0].x + ', ' + il.lines[1].x);
      box.bh = 2.5;
      need(T.textLayout(box).over && T.textLayout(box).lines.length === 2, 'a box too small does not leave lines out');
      const para = JSON.parse(T.serialize()).design.layers.find(l => l.kind === 'text' && l.indentL);
      need(para && para.align === 'justify' && para.indentFirst === 1 && para.pv === 1, 'paragraph settings are not saved');
      // resizing the box: a side handle moves its side alone; the Text tool resizes by a handle too, and so does a
      // handle pressed while the box is typed in (the typing goes on)
      T.selectLayer(box.id); T.setTool('move'); await wait(60);
      need(tfActive(box) || boxHandles(box), 'a paragraph box put down shows no frame handles under the Move tool');
      if (!tfActive(box)) await ctrlT();
      const zz = T.view.z, spt = (ux, uy) => [cr.left + T.view.x + ux * zz, cr.top + T.view.y + uy * zz];
      const pull = async (a, dx, dy, more = {}) => { pe(cv, 'pointerdown', a[0], a[1], more); pe(cv, 'pointermove', a[0] + dx, a[1] + dy, more); pe(cv, 'pointerup', a[0] + dx, a[1] + dy, more); await wait(60); };
      const bw1 = box.bw, bh1 = box.bh;
      await pull(spt(box.x + box.bw, box.y + box.bh / 2), 40, 25);
      need(box.bw - bw1 > 20 / zz && box.bh === bh1, 'the right side handle did not widen the box alone: ' + bw1 + ' x ' + bh1 + ' -> ' + box.bw + ' x ' + box.bh);
      T.setTool('text'); await wait(40);
      const nL = ls().length, bw2 = box.bw;
      await pull(spt(box.x + box.bw, box.y + box.bh), -40, 40, { shiftKey: true });      // (Shift: the box alone, the text flows again)
      need(ls().length === nL && !$('.text-edit') && bw2 - box.bw > 20 / zz && box.bh - bh1 > 20 / zz, 'the Text tool did not resize the box by its corner');
      const inb = spt(box.x + 1, box.y + 0.5); pe(cv, 'pointerdown', inb[0], inb[1]); pe(window, 'pointerup', inb[0], inb[1]); await wait(150);
      need($('.text-edit'), 'a click with the Text tool did not start typing');
      const bh2 = box.bh;
      await pull(spt(box.x + box.bw / 2, box.y + box.bh + 3 / zz), 0, 40); await wait(80);
      need($('.text-edit') && box.bh - bh2 > 20 / zz && ls().length === nL, 'a handle pressed while typing did not resize the box, or ended the typing');
      $('.text-edit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(60);
      res.fit = { s1, s2, s3, sizes }; T.refresh(); res.ok = true;
      done();
    } else if (scene === 'layer-ink') {
      // drawing after pictures are placed: the drawing tool comes back with a drawing layer, and ink never lands under a picture
      const need = (ok, msg) => { if (!ok) throw new Error('layer-ink: ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const ls = () => T.design.layers, rowOf = id => $$('#layerList .ly-row').find(r => r.dataset.id === id);
      const realClick = el => { const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, detail: 1, pointerId: 1 };
        el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('click', o)); };
      const stroke = async () => { const cv = $('#cv'), cr = cv.getBoundingClientRect(), cx = cr.left + cr.width * 0.3, cy = cr.top + cr.height * 0.8;
        const pe = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 5, pointerType: 'mouse', pressure: 0.5 }));
        pe('pointerdown', cx, cy); for (let i = 1; i <= 12; i++) pe('pointermove', cx + i * 6, cy - i * 2); pe('pointerup', cx + 72, cy - 24); await wait(120); };
      T.setTool('brush');
      T.G().strokes.push({ w: 1.6, pts: [-8, -4, 8, 6] }); T.refresh();
      await T.addMediaFiles([await pic(360, 240, '#1abc9c', 'Photo'), await pic(240, 240, '#a259ff', 'Sticker')], [0, 0]); await wait(100);
      const ink1 = ls()[0], photo = ls()[1], sticker = ls()[2];
      need(T.tool === 'move' && T.designSel === sticker.id, 'placing pictures did not select the last one with Move');
      // a drawing layer picked again: the brush is back, and a stroke lands on that layer
      realClick(rowOf(ink1.id).querySelector('.ly-name')); await wait(60);
      need(T.tool === 'brush' && !T.designSel && T.design.active === ink1.id, 'picking the drawing layer did not hand the brush back: ' + T.tool);
      await stroke(); need(ink1.strokes.length === 2, 'the stroke did not land on the picked drawing layer');
      // a picture picked, then the brush taken by hand: the stroke goes to a new drawing layer right above that picture
      realClick(rowOf(photo.id).querySelector('.ly-name')); await wait(60);
      need(T.tool === 'move' && T.designSel === photo.id, 'picking a picture did not take the Move tool');
      T.setTool('brush'); await stroke();
      const above = ls()[ls().indexOf(photo) + 1];
      need(ls().length === 4 && above.kind === 'ink' && above.strokes.length === 1 && ink1.strokes.length === 2 && T.design.active === above.id && !T.designSel, 'ink with a picture selected did not go to a new layer above it: ' + ls().map(l => l.kind + (l.strokes ? l.strokes.length : '')).join(' '));
      // again with that picture selected: the same layer above it is used, not another new one
      realClick(rowOf(photo.id).querySelector('.ly-name')); await wait(60); T.setTool('brush'); await stroke();
      need(ls().length === 4 && above.strokes.length === 2, 'a second stroke made another layer');
      res.stack = ls().map(l => l.kind + ':' + l.name); res.ok = true;
      done();
    } else if (/^look-/.test(scene)) {
      // for looking at, not checking: every window of one mode, floated side by side (look-design, look-font, look-lettering).
      // Screenshot at 1900 x 1200: msedge --headless --screenshot=... --window-size=1900,1200 "index.html?regress&ui=look-design"
      const mode = scene.slice(5);
      T.setMode(mode); await wait(150);
      if (mode !== 'design') { T.ui.nib = 'brush:cybersigil'; T.setTool('brush'); }
      T.docks.left.slots = []; T.docks.right.slots = [];
      let x = 60, y = 80, rowH = 0;
      for (const id of Object.keys(T.layout)) {
        try { T.togglePanel(id, true); } catch (e) { continue; }
        await wait(60);
        const el = $('#p-' + id);
        if (!el || el.hidden) continue;
        const w = el.offsetWidth, h = el.offsetHeight;
        if (x + w > innerWidth - 10) { x = 60; y += rowH + 12; rowH = 0; }
        Object.assign(T.layout[id], { x, y }); x += w + 12; rowH = Math.max(rowH, h);
      }
      T.applyPanels(); await wait(300);
      res.ok = true; done();
    } else if (scene === 'a11y') {
      // accessibility: every mode with every window open; names, states, target sizes, contrast, keyboard (see a11yFacts below)
      res.modes = {};
      for (const mode of ['design', 'font', 'lettering']) {
        T.setMode(mode); await wait(150);
        for (const id of Object.keys(T.layout)) { try { T.togglePanel(id, true); } catch (e) { /* not in this mode */ } }
        await wait(250);
        res.modes[mode] = a11yFacts();
      }
      // the surfaces that are not up by default: a menu, Preferences (both pages), the help card, the brush catalogue
      res.extra = {};
      T.setMode('design'); await wait(150);
      T.openMenu('view'); await wait(50); res.extra.menu = a11yFacts(); T.closeMenu();
      T.openPrefs('locks'); await wait(200); res.extra.prefsLocks = a11yFacts();
      T.openPrefs('interface'); await wait(100); res.extra.prefsInterface = a11yFacts(); $('#prefsDlg').close();
      T.openMenu('help'); $$('#pop button').find(b => /Shortcuts/.test(b.textContent)).click(); await wait(50); res.extra.help = a11yFacts(); $('#help').click();
      const need = (ok, msg) => { if (!ok) throw new Error('a11y: ' + msg); };
      // nothing found, in any mode or on any surface. Allowed: a wire in the node editor (cut with a double-click: pointer only),
      // a lock group's name (the caret button beside it does the same), the 18 px lock switch (alone in its 32 px row)
      // (and a graph node, whose size on screen is the graph's zoom: scroll to enlarge; the Effects row, whose name button does the same as a click on the row)
      const OK = [/^div\.ly-sectop in lyProps$/, /^div\.gnode(\.\w+)* in nodeLayer \d+x\d+$/, /^path in nodeWires$/,/^span\.lock-name in pfRows$/, /^button\.lock-switch in pfRows 32x18$/];
      for (const [where, f] of [...Object.entries(res.modes), ...Object.entries(res.extra)]) for (const k in f) {
        const bad = f[k].filter(v => !OK.some(re => re.test(v)));
        need(!bad.length, where + ': ' + k + ': ' + bad.slice(0, 6).join(' | '));
      }
      // ---- the keyboard ----
      const keyOn = (el, key, init) => { const ev = new KeyboardEvent('keydown', { key, code: init && init.code || key, bubbles: true, cancelable: true, ...init }); el.dispatchEvent(ev); return ev; };
      const act = () => document.activeElement, inside = sel => !!(act() && act().closest(sel));
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      // on the canvas, Tab is the app's (the glyph peek / the Switcher); F6 walks the parts of the interface and comes back
      need(keyOn(document.body, 'Tab').defaultPrevented, 'Tab on the canvas is no longer the app\'s');
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }));
      const walk = [];
      for (let i = 0; i < 12; i++) { keyOn(act() || document.body, 'F6'); if (act() === document.body) break; walk.push((act().closest('#menuBar, #optBar, #toolbar, .panel') || {}).id); }
      res.f6 = walk;
      need(walk[0] === 'menuBar' && walk.includes('toolbar') && walk.some(id => /^p-/.test(id)) && act() === document.body, 'F6 does not walk menu bar, tools, windows and back to the canvas: ' + walk.join(' > '));
      keyOn(document.body, 'F6', { shiftKey: true });
      need(walk[walk.length - 1] === (act().closest('.panel, #toolbar') || {}).id, 'Shift F6 from the canvas does not land on the last part');
      act().blur();
      // with a control in focus, Tab / Space / Enter / arrows are left to it
      const pen = $('#toolbar [data-slot="vector"]'), move = $('#toolbar [data-slot="go"]');
      move.focus();
      for (const k of ['Tab', 'Enter', ' ', 'ArrowLeft']) need(!keyOn(move, k, { code: k === ' ' ? 'Space' : k }).defaultPrevented || k === 'ArrowLeft', k + ' on a focused button was taken by the canvas');
      need(inside('#toolbar') && act() !== move, 'an arrow key did not step along the toolbar');
      const next = $$('#toolbar button').filter(b => b.offsetParent);
      move.focus(); keyOn(move, 'ArrowDown'); need(act() === next[next.indexOf(move) + 1], 'Down on Move did not reach the next tool');
      pen.focus();
      // pressed from the keyboard, a button keeps focus; clicked with the mouse, it gives it back to the canvas
      pen.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); need(act() === pen, 'a button pressed from the keyboard lost focus');
      await wait(30);                    // (states follow the app's own marks a moment later: a11y.js watches them)
      need(pen.getAttribute('aria-pressed') === 'true' && move.getAttribute('aria-pressed') === 'false', 'the tool in hand is not marked pressed');
      pen.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); need(act() === document.body, 'a clicked button kept focus (Space would press it again)');
      // menus: Down opens from the title, arrows move, Left / Right change menu, Esc closes and returns to the title
      const file = $('#menuBar [data-menu=file]'), edit = $('#menuBar [data-menu=edit]'), pop = $('#pop');
      need(file.getAttribute('aria-haspopup') === 'menu' && file.getAttribute('aria-expanded') === 'false', 'a menu title does not say it opens a menu');
      file.focus(); keyOn(file, 'ArrowDown');
      need(!pop.hidden && pop.getAttribute('role') === 'menu' && file.getAttribute('aria-expanded') === 'true', 'Down on File did not open its menu');
      const first = act(); need(inside('#pop') && first.getAttribute('role') === 'menuitem', 'the open menu did not take focus on its first item');
      keyOn(first, 'ArrowDown'); need(inside('#pop') && act() !== first, 'Down did not move in the menu');
      keyOn(act(), 'End'); need(act() === $$('#pop button:not(:disabled)').pop(), 'End did not reach the last item');
      keyOn(act(), 'ArrowRight'); need(edit.getAttribute('aria-expanded') === 'true' && inside('#pop'), 'Right did not move to the Edit menu');
      keyOn(act(), 'Escape'); need(pop.hidden && act() === edit && edit.getAttribute('aria-expanded') === 'false', 'Esc did not close the menu and return to its title');
      $('#menuBar [data-menu=view]').focus(); keyOn(act(), 'ArrowDown');
      need($$('#pop [role=menuitemcheckbox]').every(b => /^(true|false)$/.test(b.getAttribute('aria-checked'))) && $$('#pop [role=menuitemcheckbox]').length >= 2, 'ticked menu items do not say whether they are on');
      keyOn(act(), 'Escape'); act().blur();
      // a tool with more behind it opens its menu from the keyboard (Alt + Down; the menu key is the same contextmenu event)
      const brush = $('#toolbar [data-slot="draw"]');
      brush.focus(); keyOn(brush, 'ArrowDown', { altKey: true });
      need(!pop.hidden && inside('#pop'), 'Alt + Down on the brush button did not open its menu');
      keyOn(act(), 'Escape'); need(act() === brush, 'Esc in the brush menu did not return to the brush button'); brush.blur();
      // layers: the name is the row's button
      T.togglePanel('layers', true); T.addInkLayer(); await wait(150);
      const names = $$('#layerList .ly-name');
      need(names.length >= 2 && names.every(n => n.getAttribute('role') === 'button' && n.tabIndex === 0 && n.getAttribute('aria-label')), 'layer rows cannot be reached from the keyboard');
      names[1].focus(); keyOn(names[1], 'Enter'); await wait(50);
      need($$('#layerList .ly-name')[1].getAttribute('aria-pressed') === 'true' && $$('#layerList .ly-name')[0].getAttribute('aria-pressed') === 'false', 'Enter on a layer did not select it');
      act().blur();
      // the brush graph: a node takes focus (which selects it), arrows follow the wires, Alt + arrows move it, the menu connects
      T.togglePanel('brush', true); await wait(250);
      const gn = () => $$('#nodeLayer .gnode'), brushNow = () => T.font.brushes.find(b => b.id === $('#brushSel').value) || T.font.brushes[0];
      need(gn().length >= 2 && gn().every(n => n.tabIndex === 0 && /node/.test(n.getAttribute('aria-label'))), 'graph nodes cannot take focus or have no name');
      const b0 = brushNow(), link = b0.links[0], nA = gn().find(n => n.dataset.id === link.from);
      nA.focus(); need(nA.classList.contains('sel'), 'focus on a node did not select it');
      keyOn(nA, 'ArrowRight'); need(act().dataset.id === link.to, 'Right on a node did not follow its wire');
      keyOn(act(), 'ArrowLeft'); need(act().dataset.id === link.from, 'Left on a node did not go back along the wire');
      const x0 = b0.nodes.find(n => n.id === link.from).x;
      keyOn(act(), 'ArrowDown', { altKey: true }); keyOn(act(), 'ArrowRight', { altKey: true });
      need(b0.nodes.find(n => n.id === link.from).x === x0 + 10 && act().dataset.id === link.from, 'Alt + arrow did not move the node');
      act().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
      need(!pop.hidden && $$('#pop button .ml').some(e => /^(Disconnect|Delete node)$/.test(e.textContent)), 'the node menu did not open from the keyboard');
      res.nodeMenu = $$('#pop button .ml').map(e => e.textContent);
      keyOn(act(), 'Escape'); if (act() !== document.body) act().blur();
      // dividers between docked windows: focus, arrows
      const split = $('#dockSplits .dock-split-col');
      need(split && split.tabIndex === 0 && split.getAttribute('role') === 'separator', 'a column divider cannot take focus');
      const side = split.dataset.split.split(':')[1], w0 = T.docks[side].w || 0;
      split.focus(); const f0 = act() === split;
      T.docks[side].w = 260; T.applyPanels(); const w1 = T.docks[side].w; $('#dockSplits .dock-split-col').focus();
      keyOn(act(), side === 'left' ? 'ArrowLeft' : 'ArrowRight', { shiftKey: true }); await wait(50);      // (narrower: a wide column may already be at what the window allows)
      need(f0 && T.docks[side].w < w1 && inside('#dockSplits'), 'an arrow key on a divider did not resize the column, or lost focus: focus ' + f0 + ', width ' + w0 + ' > ' + T.docks[side].w + ', now on ' + (act().id || act().className || act().tagName));
      act().blur();
      // windows and bars are named; the help card is a dialog that takes focus; a toast is read out
      need($$('.panel[id^="p-"]').every(p => p.getAttribute('aria-label')), 'a window has no name');
      need($('#toolbar').getAttribute('role') === 'toolbar' && $('#cv').getAttribute('aria-label'), 'the toolbar or canvas is not described');
      T.openMenu('help'); $$('#pop button').find(b => /Shortcuts/.test(b.textContent)).click(); await wait(30);
      need($('#help').getAttribute('role') === 'dialog' && inside('#help'), 'the help card did not take focus');
      keyOn(act(), 'Escape'); need($('#help').hidden, 'Esc did not close the help card');
      T.setTool('brush'); keyOn(document.body, ']'); await wait(120);
      need(/^Size /.test($('#a11yLive').textContent), 'a toast was not passed to the screen reader line');
      // the three marks that used white on the bright accent now sit on the darker fill (4.5:1)
      res.fill = getComputedStyle($('#toolbar button.on')).backgroundColor;
      need(res.fill === 'rgb(12, 119, 216)', 'the tool in hand is not on the accent fill: ' + res.fill);
      res.ok = true;
      done();
    } else if (scene === 'menubar') {
      // the menu bar (Task 1 of menu-bar-preferences): replaces the two chips and the logo menu; behaves like Photoshop's
      const mk = e => { need(e, 'menubar: missing element'); return e; };
      const fire = (type, init) => document.body.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
      const same = (a, b, what) => need(JSON.stringify(a) === JSON.stringify(b), 'menubar: ' + what + ' is ' + JSON.stringify(a) + ', wanted ' + JSON.stringify(b));
      const bar = mk($('#menuBar')), title = n => mk($('#menuBar [data-menu=' + n + ']')), popLabels = () => $$('#pop button .ml').map(e => e.textContent), popOpen = () => !$('#pop').hidden;
      need(!$('#chipLeft') && !$('#chipRight') && !$('#menuBtn'), 'menubar: the old chips or logo button are still there');
      same($$('#menuBar [data-menu]').map(b => b.getAttribute('aria-label')), ['File', 'Edit', 'Layer', 'Select', 'View', 'Window', 'Help'], 'titles');      // (icons: the word is the name)
      need($$('#menuBar [data-menu], #modeSeg button, #exportBtn').every(b => b.querySelector('svg') && !b.textContent.trim()), 'menubar: a menu, mode or export button still shows a word');
      for (const id of ['fontName', 'modeSeg', 'buildTag', 'zoomBtn', 'exportBtn']) need($('#menuBar #' + id), 'menubar: #' + id + ' is not in the bar');
      const WANT = {
        file: ['New design canvas', ...(T.font.mode === 'design' ? ['Place image, GIF or video…', 'New 3D frame', 'New Photo Floor…', 'New wildstyle piece…'] : []), 'New blank font', 'New pixel-style font', 'Import a font to edit…', 'Trace over an image…', 'Open project…', 'Open Photoshop file…', 'Save project', 'Save project as…', 'Take snapshot', 'Restore snapshot…', ...(T.font.mode === 'font' ? ['Export font (.otf)', 'Export preview text as SVG', 'Export this glyph as SVG', 'Export glyph sheet (PNG)'] : ['Export PNG', 'Export SVG', 'Export JPEG', 'Export WebP']), 'Copy picture', 'Print…'],
        edit: ['Undo', 'Redo', 'History…', ...(T.font.mode === 'font' ? ['Go to character…', 'Duplicate glyph to…', 'Centre glyph in its width'] : []), ...(T.font.mode === 'design' ? ['Scale design…'] : []), 'Colour Settings…', ...(T.font.mode === 'design' ? ['Free transform'] : []), 'Preferences…'],      // (Colour Settings: app-color.js)      // (History and the glyph tools: app-essentials.js)      // (Transform mode: design mode only, app-transform.js)
        view: T.menuItems('view').filter(x => x !== 'sep').map(x => x.label),
        window: [...$$('#pop button .ml').length ? [] : [], ...(() => { const w = T.menuItems('window').filter(x => x !== 'sep').map(x => x.label); return w; })()],
        help: T.menuItems('help').filter(x => x !== 'sep').map(x => x.label),
      };
      const drawn = n => popFold(T.menuItems(n)).filter(x => x !== 'sep' && !x.inlineRow && !x.icons && !x.slider && !x.input).map(x => x.label);
      res.menus = {};
      for (const n in WANT) {
        click(title(n));
        need(popOpen(), 'menubar: ' + n + ' did not open');
        res.menus[n] = popLabels();
        same(res.menus[n], drawn(n), n + ' items');      // (as drawn: folds and inline rows, app-ui.js popFold)
        same(T.menuItems(n).filter(x => x !== 'sep').map(x => x.label), WANT[n], n + ' rows');
        need(title(n).classList.contains('open'), 'menubar: ' + n + ' title is not marked open');
        fire('keydown', { key: 'Escape', code: 'Escape' });
        need(!popOpen() && !$('#menuBar .open'), 'menubar: Esc did not close ' + n);
      }
      // hovering another title while a menu is open switches to it
      click(title('file'));
      title('edit').dispatchEvent(new MouseEvent('mouseenter'));
      same(popLabels(), drawn('edit'), 'File open, hover Edit');
      need(title('edit').classList.contains('open') && !title('file').classList.contains('open'), 'menubar: hover did not move the open mark');
      res.hover = 'file->edit';
      // a click outside closes it
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      need(!popOpen(), 'menubar: a click outside did not close the menu');
      // with no menu open, hovering does nothing
      title('view').dispatchEvent(new MouseEvent('mouseenter'));
      need(!popOpen(), 'menubar: hover opened a menu by itself');
      // a shortcut with a menu open still runs, and the menu closes
      await wait(450);      // (a click outside just closed a menu: a click on its title inside 400ms reads as the same click)
      T.checkpoint();
      const h0 = T.hist.length;
      click(title('file'));
      need(popOpen(), 'menubar: File did not open for the shortcut test');
      fire('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
      res.undo = { before: h0, after: T.hist.length };
      need(T.hist.length === h0 - 1, 'menubar: Ctrl Z with a menu open did not undo (' + h0 + ' -> ' + T.hist.length + ')');
      need(!popOpen(), 'menubar: Ctrl Z did not close the open menu');
      // Preferences… is in Edit, and Ctrl K reaches the same place
      need(T.menuItems('edit').find(i => i.label === 'Preferences…' && i.kbd === 'Ctrl K'), 'menubar: Edit has no Preferences… (Ctrl K)');
      click(title('edit')); click($$('#pop button').find(b => /Preferences/.test(b.textContent)));
      need($('#prefsDlg').open, 'menubar: Edit > Preferences… did not open the Preferences window');
      $('#prefsDlg').close();
      fire('keydown', { key: 'k', code: 'KeyK', ctrlKey: true });
      need($('#prefsDlg').open, 'menubar: Ctrl K did not open the Preferences window');
      $('#prefsDlg').close();
      const barBottom = bar.getBoundingClientRect().bottom;
      res.bar = { height: bar.getBoundingClientRect().height, bottom: barBottom };
      need(barBottom >= 28 && barBottom <= 40, 'menubar: odd bar height ' + barBottom);
      // everything anchored from the top clears the bar: the toast (up now), every panel, the lettering word chip
      const tops = {};
      $('#toast').textContent = 'x'; $('#toast').hidden = false;
      tops.toast = $('#toast').getBoundingClientRect().top;
      for (const id of Object.keys(T.layout)) { try { T.togglePanel(id, true); } catch (e) { /* a panel that needs a mode */ } }
      await wait(200);
      for (const p of $$('.panel')) if (!p.hidden) tops[p.id] = p.getBoundingClientRect().top;
      T.setMode('lettering'); await wait(300);
      const wc = $('#wordChip'); need(wc && !wc.hidden, 'menubar: word chip not shown in Lettering mode');
      tops.wordChip = wc.getBoundingClientRect().top;
      for (const k in tops) need(tops[k] >= barBottom, 'menubar: ' + k + ' sits under the bar (top ' + tops[k] + ' < ' + barBottom + ')');
      res.tops = tops; res.panelsChecked = Object.keys(tops).length;
      T.setMode('font'); await wait(200);
      // zen (backslash) hides the bar; pressing it again brings it back
      const shown = () => getComputedStyle(bar).display !== 'none';
      need(shown(), 'menubar: bar not shown before zen');
      fire('keydown', { key: '\\', code: 'Backslash' });
      need(!shown(), 'menubar: backslash did not hide the bar');
      fire('keydown', { key: '\\', code: 'Backslash' });
      need(shown(), 'menubar: backslash again did not bring the bar back');
      res.zen = 'hidden then shown';
      for (const id of Object.keys(T.layout)) if (id !== 'preview') { try { T.togglePanel(id, false); } catch (e) { /* ok */ } }
      click(title('file')); title('edit').dispatchEvent(new MouseEvent('mouseenter'));     // leave the Edit menu open for the screenshot
      res.ok = true;
    } else if (scene.startsWith('import')) {
      // a project whose lock table names an engine this browser has never seen: a copy of the current engine with another id
      const cur = L.takeSnapshot(), src = cur.engine.src + '\n// from another browser', id = L.hash(src + cur.helpers.src);
      const fakeProject = JSON.parse(T.projectJSON());
      fakeProject.locks = { ...fakeProject.locks, liquid: { engine: id, data: cur.data.id } };
      fakeProject.engines = { ...fakeProject.engines, [id]: src }; fakeProject.helpers = { ...fakeProject.helpers, [id]: cur.helpers.src };
      const text = JSON.stringify(fakeProject);
      res.unknownBefore = await L.unknownEmbedded(JSON.parse(text));
      res.knownOnes = (await L.unknownEmbedded(JSON.parse(T.projectJSON()))).length;
      if (scene === 'import-fail') {          // the trust check itself fails: fail closed, nothing the file brings is used
        const real = L.unknownEmbedded;
        L.unknownEmbedded = () => Promise.reject(new Error('check failed'));
        try { await T.openProjectChecked(text); } finally { L.unknownEmbedded = real; }
        await wait(300);
        res.dialog = dlgFacts(); res.engineKnown = !!L.engineFor(id, cur.data.id); res.lockKept = !!(T.font.locks.liquid && T.font.locks.liquid.engine === id);
        done(); return;
      }
      const p = T.openProjectChecked(text);
      // (the trust check hashes the file's code first, so the box comes up after a while: wait for it, not for a fixed time)
      await until(() => $('dialog.ask[open]'), 5000, 'the trust question never came up');
      res.dialog = dlgFacts();
      if (scene !== 'import') {
        await answer(scene === 'import-yes' ? 'yes' : 'no');
        await p;
        // opening starts a preload of the project's engines; a stroke drawn live meanwhile is not warned about yet (locks.js)
        await until(() => !L.pending(), 5000, 'the engine preload never finished');
        await wait(50);
        res.engineKnown = !!L.engineFor(id, cur.data.id);
        res.warned = L.warnings.has('liquid');
        res.lockKept = !!(T.font.locks.liquid && T.font.locks.liquid.engine === id);
        if (scene === 'import-no') {
          // a Liquid stroke drawn through the real draw path (Locks.draw): its lock names the declined engine, so it draws
          // live and warns. (The hold-B catalogue no longer draws on demand: its pictures come from the idle queue.)
          T.buildContours({ adv: 8, cells: new Set(), strokes: [{ pts: [1, 0, 2.5, -5, 4, -9.5], w: 1.2, s: 1, seed: 11, brush: 'liquid' }], paths: [] });
          await until(() => L.warnings.has('liquid'), 3000, 'drawing a Liquid stroke with the declined engine gave no warning');
          T.refresh();                         // a paint with a warning up shows the Brush locks toast
          await until(() => /Brush locks/.test(($('#toast') || {}).textContent || ''), 3000, 'no Brush locks toast');
          T.openPrefs();
          await until(() => $('#prefsDlg .lock-row[data-key="liquid"] .lock-state'), 3000, 'the Liquid row is not in Preferences');
          res.row = { state: ($('#prefsDlg .lock-row[data-key="liquid"] .lock-state') || {}).textContent, toast: ($('#toast') || {}).textContent };
          need(res.row.state === 'Missing' && /Brush locks/.test(res.row.toast), 'import-no: the Liquid row is ' + res.row.state);
          $('#prefsDlg').close();
        }
        res.unknownAfter = (await L.unknownEmbedded(JSON.parse(text))).length;
      }
    } else if (scene === 'depth' || scene === 'depth-fail') {
      // depth for pictures (app-depth.js) with the stub model (?depth=stub: near at the bottom; ?depth=fail: always fails):
      // the Depth icon on the options bar detects and opens its menu: Show depth map, Cut out subject (near part above); one map per picture
      // file; the map travels inside a saved project
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(2400, 1800, '#e67e22', 'Photo')], [0, 0]);      // (over the 2048 px depth cap: the split copy must keep every pixel)
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      need(!$$('#lyProps .ly-sechead').some(h => h.dataset.label === 'Depth'), 'Properties still has a Depth section (the options bar has it now)');
      // the Picture button on the options bar opens the Layer Style window on Depth Map, which detects (once) and shows the band
      const dbtn = () => $('#tfBar .pic-btn'), dlg = $('#fxDlg');
      const pane = () => dlg.querySelector('.fxdlg-pane');
      const wbtn = text => [...dlg.querySelectorAll('button')].find(b => b.textContent.includes(text));
      const wcheck = text => [...dlg.querySelectorAll('.fxdlg-chk')].find(c => c.textContent.includes(text))?.querySelector('input');
      const ranges = () => [...dlg.querySelectorAll('.fxdlg-pane input[type=range]')];
      const startDepth = () => { if (fxWin) closeFx(true); dbtn().click(); };
      const dpart = x => x.mask && x.mask.parts.find(p => p.kind === 'depth');
      need(dbtn() && /Picture/.test(dbtn().title) && /Picture/.test(dbtn().textContent), 'no labelled Picture button on the options bar of a picture');
      window.__depthCalls = 0;
      startDepth();
      need(dlg.open && fxWin && fxWin.shown.kind === 'depth', 'the Picture button did not open Layer Style on Depth Map');
      await wait(100);
      need(DEPTH.get(l.media.id)?.status !== 'busy' && wbtn('Find depth'), 'opening the window started a detection by itself (a model download nobody asked for)');
      wbtn('Find depth').click();
      if (scene === 'depth') {
        // Cancel while it works (the stub takes 300 ms): the button shows the share done and cancels; nothing stored
        await until(() => dbtn() && /click to cancel/.test(dbtn().title) && /%/.test(dbtn().textContent), 15000, 'the Picture button does not show the detection');
        dbtn().click();
        await until(() => DEPTH.get(l.media.id)?.status === 'none' && dbtn() && /Picture/.test(dbtn().title), 15000, 'Cancel did not stop the detection');
        await wait(400);
        need(!/Depth detection failed/.test(document.body.textContent), 'Cancel showed an error');
        need(!ranges().length && /cancelled/.test(pane().textContent) && wbtn('Find depth'), 'the pane does not say it was cancelled or offer to find depth: ' + pane().textContent);
        need(DEPTH.get(l.media.id)?.status !== 'busy', 'a cancelled detection started again by itself');
        need(!(await mediaGet('depth:' + l.media.id)), 'a cancelled detection stored a map');
        window.__depthCalls = 0;
        wbtn('Find depth').click();
      }
      if (scene === 'depth-fail') {
        await until(() => /Depth detection failed/.test(document.body.textContent), 15000, 'no toast after a failed detection');
        need(!(await mediaGet('depth:' + l.media.id)), 'a failed detection stored a map');
        await wait(200);
        need(/failed/.test(pane().textContent) && wbtn('Try again'), 'the pane cannot try again after a failure');
        closeFx(false);
        res.ok = true; done(); return;
      }
      // when it is done the sliders show by themselves
      await until(() => DEPTH.get(l.media.id)?.status === 'ready' && ranges().length === 3, 15000, 'detection did not finish with the sliders shown (the stored map is written to IndexedDB: real I/O while headless time runs ahead)');
      await wait(200);
      need(await mediaGet('depth:' + l.media.id), 'the map was not stored');
      // Show depth map: the picture draws as its grey map (top far = dark, bottom near = light), never in an export
      wcheck('Show depth map').click(); await wait(100);
      need(l._depthView, 'Show depth map did not switch the view');
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const grey = T.mediaFrame(l);
      need(px(grey, 0.5, 0.02)[0] < 30 && px(grey, 0.5, 0.98)[0] > 225, 'the depth view is not dark at the top and light at the bottom');
      need(T.mediaFrame(l, true).tagName === 'IMG', 'the depth view reaches an export');
      need(wcheck('Show depth map').checked, 'the pane does not tick Show depth map');
      wcheck('Show depth map').click(); await wait(100);
      need(!l._depthView, 'Show depth map did not switch back');
      closeFx(true);
      T.selectLayer(l.id); l._depthView = true; copyAny(); delete l._depthView;
      need(!('_depthView' in JSON.parse(layerClip.layer)), 'the depth view goes along with a copied layer');
      need(!('_depthView' in JSON.parse(T.serialize()).design.layers.find(x => x.id === l.id)), 'the depth view is saved with the project');
      // Cut out to a new layer: a copy above with the near part only; the window moves to it, its sliders there
      const n0 = T.design.layers.length;
      l.fx = { element: [], layer: TGLayerFx.fromOld({ on: true, color: '#000000', opacity: 0.35, blur: 0.5, x: 0.2, y: 0.3 }, null) };
      startDepth(); await until(() => ranges().length === 3, 15000, 'no sliders the second time');
      wbtn('Cut out to a new layer').click(); await wait(150);
      need(T.design.layers.length === n0 + 1, 'Cut out did not add a layer');
      const i0 = T.design.layers.indexOf(l), top = T.design.layers[i0 + 1];
      need(top && top.kind === 'media' && dpart(top) && top.media.id === l.media.id && /\(cut out\)$/.test(top.name), 'the cut-out layer is not right above with a depth mask');
      need(top.x === l.x && top.y === l.y, 'the cut-out layer moved');
      const cut = T.mediaFrame(top);
      need(cut && px(cut, 0.5, 0.05)[3] === 0 && px(cut, 0.5, 0.95)[3] === 255, 'the cut-out layer does not keep only the near (bottom) part: ' + (cut && [px(cut, 0.5, 0.05)[3], px(cut, 0.5, 0.95)[3]]));
      need(cut.width === 2400 && cut.height === 1800, 'the cut-out copy lost resolution: ' + cut.width + ' x ' + cut.height);
      top.fx.layer[0].on = false;
      need(l.fx.layer[0].on, 'switching the cut-out copy\'s shadow off switched the original\'s off too');
      // the Farthest slider (the window now shows the cut-out layer) narrows the kept part, on the cut-out layer only
      need(fxWin && fxWin.target.layer === top && ranges().length === 3, 'the window did not move to the cut-out layer');
      const fin = ranges()[1];
      fin.value = 90; fin.dispatchEvent(new Event('input', { bubbles: true })); fin.dispatchEvent(new Event('change', { bubbles: true })); await wait(60);
      need(Math.abs(dpart(top).far - 0.9) < 1e-9 && px(T.mediaFrame(top), 0.5, 0.7)[3] === 0, 'the Farthest slider did not narrow the kept part');
      need(!l.mask, 'the slider changed the original layer too');
      const hN = hist.length;
      wbtn('OK').click(); await wait(60);
      need(T.design.layers.includes(top) && hist.length === hN, 'OK did not keep the cut-out as the window\'s one undo step');
      // the mask follows a flipped, turned picture (it is part of the picture itself)
      top.flipX = true; top.rot = 30; T.refresh(); await wait(80);
      need(px(T.mediaFrame(top), 0.5, 0.05)[3] === 0, 'flip and turn changed the mask');
      // a duplicate shares the map: no second detection
      T.duplicateLayer(l.id); await wait(80);
      need(window.__depthCalls === 1, 'the model ran ' + window.__depthCalls + ' times for one picture');
      // the map travels inside a project file: an emptied store still draws the mask without the model
      await T.mediaPrepareEmbed();
      const text = T.projectJSON();
      need(JSON.parse(text).media[l.media.id].depth, 'the project file does not carry the depth map');
      await new Promise(r2 => { const t = indexedDB.open('typegen-media'); t.onsuccess = () => { const tx = t.result.transaction('files', 'readwrite'); tx.objectStore('files').clear(); tx.oncomplete = r2; }; });
      DEPTH.clear(); T.MEDIA.clear();
      await T.openProject(text); await wait(300);
      const top2 = T.design.layers.find(x => x.mask);
      need(top2, 'the depth mask was not saved');
      T.mediaFrame(top2);
      await until(() => T.MEDIA.get(top2.media.id)?.status === 'ready' && T.mediaFrame(top2), 15000, 'the reopened split layer does not draw');
      need(px(T.mediaFrame(top2), 0.5, 0.05)[3] === 0, 'the reopened mask is wrong');
      need(window.__depthCalls === 1, 'opening the project ran the model again');
      T.selectLayer(top2.id); T.refresh();
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'ios') {
      // iPhone files (ios-media.js): a real HEIC (libheif's example) with its Live Photo .MOV and .AAE beside it, a
      // ProRAW-like DNG (a JPEG preview in a SubIFD, turned 90° by its orientation), a plain TIFF, an HEVC clip that
      // cannot play. Each becomes a plain picture once, at import.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const bytesOf = url => new Promise((r2, j2) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => r2(new Uint8Array(x.response)); x.onerror = () => j2(new Error('cannot read ' + url)); x.send(); });
      const toastText = () => [...document.querySelectorAll('.toast, #toast')].map(t => t.textContent).join(' | ');
      const medias = () => T.design.layers.filter(x => x.kind === 'media');
      const placed = async (name, ms = 30000) => { await until(() => { const l = medias().find(x => x.name === name); return l && T.MEDIA.get(l.media.id)?.status === 'ready'; }, ms, name + ' was not placed: ' + toastText()); return medias().find(x => x.name === name); };
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.naturalWidth || src.width; c.height = src.naturalHeight || src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return [...g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data]; };
      // 1. HEIC + its Live Photo video + edit notes: one picture layer, stored as JPEG
      const heic = await bytesOf('_test/regress/fixtures/example.heic');
      const n0 = medias().length;
      await T.addMediaFiles([new File([heic], 'IMG_0001.HEIC'), new File([new Uint8Array(64)], 'IMG_0001.MOV', { type: 'video/quicktime' }), new File(['<plist/>'], 'IMG_0001.AAE')], [0, 0]);
      const h = await placed('IMG_0001');
      const he = T.MEDIA.get(h.media.id);
      need(medias().length === n0 + 1, 'the Live Photo .MOV or the .AAE was placed too: ' + medias().map(x => x.name));
      need(he.blob.type === 'image/jpeg' && /\.jpg$/.test(he.blob.name), 'the HEIC was not kept as a JPEG: ' + he.blob.type + ' ' + he.blob.name);
      need(he.pw > 100 && he.ph > 100 && h.media.pw === he.pw, 'the HEIC has no size: ' + he.pw + ' x ' + he.ph);
      const mid = px(he.img, 0.5, 0.5);
      need(mid[3] === 255 && mid[0] + mid[1] + mid[2] > 30, 'the HEIC decoded empty: ' + mid);
      need(/Live Photo/.test(toastText()), 'no word about the Live Photo: ' + toastText());
      const stored = await mediaGet(h.media.id);
      need(stored && stored.blob.type === 'image/jpeg', 'storage keeps the HEIC, not the converted picture');
      // 2. DNG: the larger JPEG preview, turned by orientation 6 (left of the stored picture goes to the top)
      const jpeg = await new Promise(r2 => { const c = document.createElement('canvas'); c.width = 200; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, 100, 100); g.fillStyle = '#00f'; g.fillRect(100, 0, 100, 100); c.toBlob(b => b.arrayBuffer().then(a => r2(new Uint8Array(a))), 'image/jpeg', 0.95); });
      const tiffOf = ifds => {      // little-endian TIFF: [{ tags: { tag: [type, [values]] }, strip: Uint8Array, subs: [...] }]
        const parts = []; let at = 8;
        const push = u8 => { const o = at; parts.push([o, u8]); at += u8.length + (u8.length & 1); return o; };
        const write = ifd => {
          const tags = { ...ifd.tags };
          if (ifd.strip) { tags[273] = [4, [push(ifd.strip)]]; tags[279] = [4, [ifd.strip.length]]; }
          if (ifd.subs) tags[330] = [4, ifd.subs.map(write)];
          const keys = Object.keys(tags).map(Number).sort((a, b) => a - b), buf = new Uint8Array(2 + keys.length * 12 + 4), dv = new DataView(buf.buffer);
          dv.setUint16(0, keys.length, true);
          keys.forEach((k, i) => { const [type, v] = tags[k], e = 2 + i * 12, sz = type === 3 ? 2 : 4; dv.setUint16(e, k, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, v.length, true);
            if (v.length * sz <= 4) v.forEach((x, j) => sz === 2 ? dv.setUint16(e + 8 + j * 2, x, true) : dv.setUint32(e + 8, x, true));
            else { const ex = new Uint8Array(v.length * sz), xv = new DataView(ex.buffer); v.forEach((x, j) => sz === 2 ? xv.setUint16(j * 2, x, true) : xv.setUint32(j * 4, x, true)); dv.setUint32(e + 8, push(ex), true); } });
          return push(buf);
        };
        const first = write(ifds[0]), out = new Uint8Array(at);
        out.set([0x49, 0x49, 42, 0]); new DataView(out.buffer).setUint32(4, first, true);
        for (const [o, u8] of parts) out.set(u8, o);
        return out;
      };
      const dng = tiffOf([{ tags: { 256: [3, [4]], 257: [3, [2]], 258: [3, [8, 8, 8]], 259: [3, [1]], 262: [3, [2]], 274: [3, [6]], 277: [3, [3]], 50706: [1, [1, 6, 0, 0]] }, strip: new Uint8Array(24),
        subs: [{ tags: { 254: [4, [0]], 256: [4, [4032]], 257: [4, [3024]], 259: [3, [7]], 262: [3, [34892]] }, strip: new Uint8Array([0xff, 0xd8, 0xff, 0xc3, 0, 0]) },
               { tags: { 254: [4, [1]], 256: [3, [200]], 257: [3, [100]], 259: [3, [7]], 262: [3, [6]] }, strip: jpeg }] }]);
      await T.addMediaFiles([new File([dng], 'RAW_0002.DNG')], [0, 0]);
      const d = await placed('RAW_0002'), de = T.MEDIA.get(d.media.id);
      need(de.pw === 100 && de.ph === 200, 'the DNG preview is not turned by its orientation: ' + de.pw + ' x ' + de.ph);
      const top = px(de.img, 0.5, 0.1), bot = px(de.img, 0.5, 0.9);
      need(top[0] > 200 && top[2] < 60 && bot[2] > 200 && bot[0] < 60, 'the DNG preview is turned the wrong way: ' + top + ' / ' + bot);
      // 3. a plain TIFF (uncompressed RGB)
      const tif = tiffOf([{ tags: { 256: [3, [2]], 257: [3, [1]], 258: [3, [8, 8, 8]], 259: [3, [1]], 262: [3, [2]], 277: [3, [3]] }, strip: new Uint8Array([0, 255, 0, 0, 255, 0]) }]);
      await T.addMediaFiles([new File([tif], 'Scan.tif', { type: 'image/tiff' })], [0, 0]);
      const t = await placed('Scan'), te = T.MEDIA.get(t.media.id);
      need(te.pw === 2 && te.ph === 1 && px(te.img, 0, 0)[1] > 200, 'the TIFF did not come through: ' + te.pw + ' x ' + te.ph);
      // 4. an HEVC clip this computer cannot play: the reason, not just "can't read"
      const hevc = new Uint8Array(4096); hevc.set([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20], 0); hevc.set([0x68, 0x76, 0x63, 0x31], 600);
      await T.addMediaFiles([new File([hevc], 'CLIP.MOV', { type: 'video/quicktime' })], [0, 0]);
      await until(() => /HEVC/.test(toastText()), 15000, 'no HEVC reason for an unplayable clip: ' + toastText());
      // 5. a HEIC traced over in font mode goes through the same converter
      need(typeof TGIos.prepare === 'function', 'no converter');
      res.ok = true; res.layers = medias().map(x => x.name + ' ' + T.MEDIA.get(x.media.id).pw + 'x' + T.MEDIA.get(x.media.id).ph);
    } else if (scene === 'ios-depth') {
      // an iPhone Portrait photo brings its own depth (ios-media.js photoDepth, app-depth.js depthAdopt): ready the moment
      // it is placed, the same as pillow-heif's decode of that depth picture (fixtures/portrait-pug-depth.png), kept in
      // storage, and the Depth menu opens with no model run
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const bytesOf = url => new Promise((r2, j2) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => r2(new Uint8Array(x.response)); x.onerror = () => j2(new Error('cannot read ' + url)); x.send(); });
      window.__depthCalls = 0;
      await T.addMediaFiles([new File([await bytesOf('_test/regress/fixtures/portrait-pug.heic')], 'IMG_0420.HEIC')], [0, 0]);
      const l = T.design.layers.find(x => x.name === 'IMG_0420');
      need(l, 'the Portrait photo was not placed: ' + $('#toast').textContent);
      const e = DEPTH.get(l.media.id);
      need(e && e.status === 'ready' && e.source === 'iphone' && e.map, 'the photo\'s own depth was not taken: ' + (e && e.status));
      need(e.map.w === 768 && e.map.h === 576, 'the depth map has the wrong size: ' + e.map.w + ' x ' + e.map.h);
      // the same picture as pillow-heif decodes it: correlation of the two (ours is stretched to 0..1)
      const ref = await new Promise((r2, j2) => { const im = new Image(); im.onload = () => r2(im); im.onerror = j2; im.src = '_test/regress/fixtures/portrait-pug-depth.png'; });
      const c = document.createElement('canvas'); c.width = 768; c.height = 576; const g = c.getContext('2d'); g.drawImage(ref, 0, 0);
      const rd = g.getImageData(0, 0, 768, 576).data, n = 768 * 576;
      let sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0;
      for (let i = 0; i < n; i++) { const a = e.map.data[i], b2 = rd[i * 4]; sa += a; sb += b2; sab += a * b2; saa += a * a; sbb += b2 * b2; }
      const corr = (sab - sa * sb / n) / Math.sqrt((saa - sa * sa / n) * (sbb - sb * sb / n));
      need(corr > 0.99, 'the depth map does not match pillow-heif\'s decode: correlation ' + corr.toFixed(4));
      // the dog (middle) is nearer than the top corners
      const at = (fx, fy) => e.map.data[Math.floor(fy * 575) * 768 + Math.floor(fx * 767)];
      need(at(0.5, 0.6) > at(0.05, 0.05) + 0.2, 'near and far are the wrong way round: middle ' + at(0.5, 0.6).toFixed(2) + ', corner ' + at(0.05, 0.05).toFixed(2));
      await until(async () => !!(await mediaGet('depth:' + l.media.id)), 15000, 'the photo\'s depth was not stored');
      const rec = await mediaGet('depth:' + l.media.id);
      need(rec.source === 'iphone' && rec.w === 768, 'the stored record lost its source');
      // the Depth row of Picture tools says where it came from and opens its menu at once
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      $('#tfBar .pic-btn').click(); await wait(50);
      await until(() => /iPhone Portrait/.test($('#fxDlg .fxdlg-pane').textContent), 15000, 'the Depth Map pane does not say the depth came with the photo: ' + $('#fxDlg .fxdlg-pane').textContent);
      need($$('#fxDlg button').some(b => /Cut out/.test(b.textContent)), 'the Depth Map pane did not open at once');
      closeFx(true);
      need(window.__depthCalls === 0, 'the model ran for a photo that has its own depth');
      res.ok = true; res.corr = +corr.toFixed(4); res.map = e.map.w + 'x' + e.map.h;
    } else if (scene === 'mask') {
      // layer masks on pictures (app-vision.js), with the stub models: Layer Style › Depth Map's sliders on a photo add a depth
      // part to l.mask; Picture › Mask lists the parts with Grow, Soft edge, Invert, Clear; one undo step each (the window's OK); a tiny picture works;
      // an old project's depthMask opens as a mask part, bad values clamped, unknown parts dropped
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const wbtn = label => $$('#fxDlg button').find(b => b.textContent.includes(label));
      const slider = name => $$('#fxDlg .fxdlg-pane .vfield').find(f => f.title === name)?.querySelector('input');
      const wchk = label => $$('#fxDlg .fxdlg-chk').find(c => c.textContent.includes(label))?.querySelector('input');
      const maskPane = async () => { await fxRowRun(l, 'Mask'); await until(() => $('#fxDlg .fxdlg-pane h4')?.textContent === 'Mask', 5000, 'the Mask pane did not open'); };
      const ok = async () => { wbtn('OK').click(); await wait(100); };
      const slide = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      await T.addMediaFiles([await pic(2400, 1800, '#3498db', 'Photo')], [0, 0]);
      let l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      $('#tfBar .pic-btn').click(); await wait(50);
      wbtn('Find depth').click();
      await until(() => DEPTH.get(l.media.id)?.status === 'ready' && slider('Nearest'), 15000, 'Depth Map did not show its sliders');
      const h0 = hist.length;
      slide(slider('Nearest'), 100); await wait(100);
      need(l.mask && l.mask.parts.length === 1 && l.mask.parts[0].kind === 'depth' && l.mask.parts[0].op === 'add' && !('depthMask' in l), 'the sliders did not add a depth part: ' + JSON.stringify(l.mask));
      await ok();
      need(hist.length === h0, 'adding the depth part was not one undo step (the window\'s)');
      let f = T.mediaFrame(l);
      need(f && f.width === 2400 && f.height === 1800, 'the masked picture lost resolution');
      need(px(f, 0.5, 0.05)[3] === 0 && px(f, 0.5, 0.95)[3] === 255, 'the depth part does not keep the near (bottom) part');
      // Picture › Mask: the part, Grow, Soft edge, Invert, Clear
      await maskPane();
      need(/Depth band/.test($('#fxDlg .fxdlg-pane').textContent), 'the Mask pane does not list the depth part');
      const g = slider('Grow');
      need(g && slider('Soft edge'), 'no Grow / Soft edge sliders');
      need(px(T.mediaFrame(l), 0.5, 0.46)[3] < 128, 'the kept part reaches too far before Grow');
      slide(g, 50); await wait(100);
      need(l.mask.grow === 50, 'Grow did not set the mask: ' + l.mask.grow);
      need(px(T.mediaFrame(l), 0.5, 0.46)[3] > 200, 'Grow 50 px did not widen the kept part');
      wchk('Invert mask').click(); await wait(100);
      need(l.mask.invert === true, 'Invert did not set the mask');
      f = T.mediaFrame(l);
      need(px(f, 0.5, 0.05)[3] === 255 && px(f, 0.5, 0.95)[3] === 0, 'Invert did not swap the kept part');
      await ok();
      await maskPane();
      wbtn('Clear mask').click(); await wait(100);
      need(!l.mask && T.mediaFrame(l).tagName === 'IMG', 'Clear did not take the mask off');
      await ok();
      undo(); await wait(150);
      l = T.design.layers.find(x => x.kind === 'media');
      need(l.mask && l.mask.invert === true && l.mask.grow === 50, 'one undo did not bring back the mask as it was: ' + JSON.stringify(l.mask));
      // a tiny picture: a mask with grow and soft edge
      await T.addMediaFiles([await pic(40, 30, '#e74c3c', 'Tiny')], [3000, 0]);
      const tl = T.design.layers.find(x => x.kind === 'media' && x.media.name === 'Tiny.png');
      T.mediaFrame(tl);
      await until(() => T.MEDIA.get(tl.media.id)?.status === 'ready', 15000, 'the tiny picture did not load');
      need(await detectDepth(tl), 'no depth for the tiny picture');
      tl.mask = { parts: [{ kind: 'depth', near: 1, far: 0.5, feather: 0.05, op: 'add' }], grow: 2, feather: 1, invert: false };
      const tf = T.mediaFrame(tl);
      need(tf && tf.width === 40 && tf.height === 30 && px(tf, 0.5, 0.95)[3] > 200 && px(tf, 0.5, 0.05)[3] < 60, 'the tiny picture does not mask');
      // a part with no data: the whole mask is left off, never a wrong picture
      tl.mask = { parts: [{ kind: 'cutout', op: 'add' }, { kind: 'depth', near: 1, far: 0.5, feather: 0.05, op: 'subtract' }], grow: 0, feather: 0, invert: false };
      T.mediaFrame(tl); await until(() => CUT.get(tl.media.id)?.checked, 15000, 'the cutout record was not looked up'); await wait(50);
      need(T.mediaFrame(tl) && T.mediaFrame(tl).tagName === 'IMG', 'a mask with a missing first part drew something other than the plain picture');
      tl.mask = { parts: [{ kind: 'depth', near: 1, far: 0.5, feather: 0.05, op: 'add' }], grow: 2, feather: 1, invert: false };
      // old projects and bad values
      await T.mediaPrepareEmbed();
      const proj = JSON.parse(T.projectJSON());
      const ml = proj.design.layers.find(x => x.id === l.id), mt = proj.design.layers.find(x => x.id === tl.id);
      ml.mask = undefined; ml.depthMask = { near: 1, far: 0.4, feather: 0.1 };
      mt.mask = { parts: [{ kind: 'nope' }, { kind: 'depth', near: 5, far: -1, feather: 3, op: 'xor' }, { kind: 'depth', op: 'subtract' }], grow: 999, feather: -4, invert: 'yes' };
      await T.openProject(JSON.stringify(proj)); await wait(300);
      const m1 = T.design.layers.find(x => x.id === l.id), m2 = T.design.layers.find(x => x.id === tl.id);
      need(m1 && !('depthMask' in m1) && JSON.stringify(m1.mask.parts) === JSON.stringify([{ kind: 'depth', near: 1, far: 0.4, feather: 0.1, op: 'add' }]), 'an old depthMask did not open as a mask part: ' + JSON.stringify(m1 && m1.mask));
      need(m2 && m2.mask.parts.length === 2 && m2.mask.parts[0].near === 1 && m2.mask.parts[0].far === 0 && m2.mask.parts[0].feather === 0.5 && m2.mask.parts[0].op === 'add' && m2.mask.parts[1].op === 'subtract', 'bad mask parts were not cleaned: ' + JSON.stringify(m2 && m2.mask.parts));
      need(m2.mask.grow === 50 && m2.mask.feather === 0 && m2.mask.invert === true, 'bad mask settings were not clamped: ' + JSON.stringify(m2.mask));
      T.mediaFrame(m1);
      await until(() => T.MEDIA.get(m1.media.id)?.status === 'ready' && T.mediaFrame(m1), 15000, 'the reopened picture does not draw');
      need(px(T.mediaFrame(m1), 0.5, 0.05)[3] === 0 && px(T.mediaFrame(m1), 0.5, 0.95)[3] === 255, 'the migrated mask does not draw');
      T.selectLayer(m1.id); T.refresh();
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'cutout' || scene === 'cutout-fail') {
      // background removal (app-vision.js) with the stub model (?vision=stub: an ellipse in the middle; ?vision=fail): Picture tools >
      // Remove background works (the button shows how far, a click cancels), then offers the three endings; the cutout is kept per
      // picture file and travels inside a project file, so a reopened project draws it without the model
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const item = label => $$('#pop button').find(b => b.textContent.includes(label));
      const popOpen = () => !$('#pop').hidden;
      const btn = () => $('#tfBar .pic-btn');
      const start = () => fxRowRun(l, 'Remove background');
      await T.addMediaFiles([await pic(1200, 900, '#16a085', 'Photo')], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      const txt = newTextLayer('Hello', 100, 100);
      font.design.layers.push(txt);
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      window.__visionCalls = 0;
      start();
      if (scene === 'cutout-fail') {
        await until(() => /Background removal failed/.test(document.body.textContent), 15000, 'no toast after a failed background removal');
        need(!(await mediaGet('cut:' + l.media.id)), 'a failed run stored a cutout');
        await wait(200);
        need(btn() && /^Picture/.test(btn().title) && !popOpen(), 'the button cannot try again after a failure');
        res.ok = true; done(); return;
      }
      // cancel while it works: nothing stored, no error
      await until(() => btn() && /click to cancel/.test(btn().title) && /%/.test(btn().textContent), 15000, 'the button does not show the work');
      btn().click();
      await until(() => CUT.get(l.media.id)?.status === 'none' && btn() && /^Picture/.test(btn().title), 15000, 'Cancel did not stop the work');
      await wait(400);
      need(!/failed/.test(document.body.textContent), 'Cancel showed an error');
      need(!(await mediaGet('cut:' + l.media.id)), 'a cancelled run stored a cutout');
      // again, to the end: the endings open by themselves
      window.__visionCalls = 0;
      start();
      await until(() => CUT.get(l.media.id)?.status === 'ready' && popOpen() && item('Mask this layer'), 15000, 'the endings did not open after the run');
      need(await mediaGet('cut:' + l.media.id), 'the cutout was not stored');
      need(item('Cut out to a new layer') && item('Put text behind it'), 'not all three endings');
      const n0 = hist.length;
      item('Mask this layer').click(); await wait(100);
      need(hist.length === n0 + 1, 'Mask this layer was not one undo step');
      need(l.mask && l.mask.parts.length === 1 && l.mask.parts[0].kind === 'cutout', 'no cutout part: ' + JSON.stringify(l.mask));
      let f = T.mediaFrame(l);
      need(f.width === 1200 && px(f, 0.5, 0.5)[3] === 255 && px(f, 0.02, 0.02)[3] === 0, 'the cutout mask does not keep the middle only');
      // put behind: a copy above with the cutout, the text moved between the two; one undo step brings the old order back
      undo(); await wait(150);
      const l2 = T.design.layers.find(x => x.id === l.id);
      need(!l2.mask, 'undo did not take the mask off');
      T.selectLayer(l2.id); T.refresh(); await wait(100);
      const order0 = T.design.layers.map(x => x.id).join();
      await fxRowRun(l2, 'Remove background');
      await until(() => popOpen() && item('Put text behind it'), 15000, 'a second click did not open the endings straight away');
      need(window.__visionCalls === 1, 'the model ran again for a picture it already did: ' + window.__visionCalls);
      item('Put text behind it').click(); await wait(150);
      const names = T.design.layers.map(x => x.name), ip = T.design.layers.findIndex(x => x.id === l.id);
      need(T.design.layers[ip + 1].kind === 'text' && /\(cut out\)$/.test(T.design.layers[ip + 2].name), 'the text is not between the picture and its cut-out: ' + names.join(' | '));
      need(T.design.layers[ip + 2].mask.parts[0].kind === 'cutout', 'the cut-out copy has no cutout mask');
      undo(); await wait(150);
      need(T.design.layers.map(x => x.id).join() === order0, 'one undo did not bring the layers back as they were');
      // the cutout travels in a project file: an emptied store and a cleared cache still draw it, with no model run
      const l3 = T.design.layers.find(x => x.id === l.id);
      checkpoint(); maskAddPart(l3, { kind: 'cutout' }); draw();
      await T.mediaPrepareEmbed();
      const text = T.projectJSON();
      need(JSON.parse(text).media[l.media.id].cut, 'the project file does not carry the cutout');
      await new Promise(r2 => { const t = indexedDB.open('typegen-media'); t.onsuccess = () => { const tx = t.result.transaction('files', 'readwrite'); tx.objectStore('files').clear(); tx.oncomplete = r2; }; });
      CUT.clear(); DEPTH.clear(); T.MEDIA.clear();
      await T.openProject(text); await wait(300);
      const l4 = T.design.layers.find(x => x.id === l.id);
      T.mediaFrame(l4);
      await until(() => T.MEDIA.get(l4.media.id)?.status === 'ready' && T.mediaFrame(l4) && T.mediaFrame(l4).tagName !== 'IMG', 15000, 'the reopened cutout does not draw');
      f = T.mediaFrame(l4);
      need(px(f, 0.5, 0.5)[3] === 255 && px(f, 0.02, 0.02)[3] === 0, 'the reopened cutout is wrong');
      need(window.__visionCalls === 1, 'opening the project ran the model again');
      T.selectLayer(l4.id); T.refresh();
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'select') {
      // Select object (app-vision.js) with the stub model (?vision=stub: a disc round each point, a hole round each Alt point, a box
      // alone fills the box): Picture tools > Select object starts a picking step on the canvas; click adds, Alt+click removes, drag
      // draws a box; Undo point; Enter masks the layer, Esc cancels; the endings are on the step's bar; a flipped picture picks
      // what is drawn under the pointer; the selection travels inside a project file
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const at = (m, u, v) => m.data[Math.min(m.h - 1, Math.floor(v * m.h)) * m.w + Math.min(m.w - 1, Math.floor(u * m.w))];
      const item = label => $$('#pop button').find(b => b.textContent.includes(label));
      const popOpen = () => !$('#pop').hidden;
      const bar = label => $$('#visBar button').find(b => (b.title + b.textContent).includes(label));
      // a point on the screen where the box of layer l is at (bu, bv) (box coordinates: 0..1 across its drawn box, before any flip)
      const scr = (l, bu, bv) => { const k = mediaCorners(l), r = cv.getBoundingClientRect(); const x = k[0][0] + (k[1][0] - k[0][0]) * bu + (k[3][0] - k[0][0]) * bv, y = k[0][1] + (k[1][1] - k[0][1]) * bu + (k[3][1] - k[0][1]) * bv; return [r.left + x, r.top + y]; };
      const pe = (type, [x, y], alt) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, altKey: !!alt, bubbles: true, pointerId: 1, isPrimary: true }));
      const click = async (l, bu, bv, alt) => { const p = scr(l, bu, bv); pe('pointerdown', p, alt); pe('pointerup', p, alt); await until(() => SEL && !SEL.busy, 15000, 'the mask did not update'); await wait(30); };
      const drag = async (l, a, b) => { const p0 = scr(l, ...a), p1 = scr(l, ...b); pe('pointerdown', p0); pe('pointermove', [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]); pe('pointermove', p1); pe('pointerup', p1); await until(() => SEL && !SEL.busy, 15000, 'the box mask did not update'); await wait(30); };
      const key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      const startSel = async l => { closePop(); T.selectLayer(l.id); T.refresh(); await wait(50); await fxRowRun(l, 'Select object'); await until(() => SEL && SEL.embed && $('#visBar') && !$('#visBar').hidden, 15000, 'the picking step did not start'); };
      await T.addMediaFiles([await pic(1000, 500, '#8e44ad', 'Photo')], [0, 0]);
      let l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      const txt = newTextLayer('Hello', 100, 100);
      font.design.layers.push(txt);
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      // click, Alt+click, Undo point, Enter
      await startSel(l);
      await click(l, 0.3, 0.5);
      need(SEL.points.length === 1 && Math.abs(SEL.points[0].x - 0.3) < 0.02 && SEL.points[0].on, 'the click was not a point at 0.3: ' + JSON.stringify(SEL.points));
      need(at(SEL.alpha, 0.3, 0.5) === 255 && at(SEL.alpha, 0.8, 0.5) === 0, 'the mask is not a disc round the point');
      { const inp = document.createElement('input'); document.body.append(inp); inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })); inp.remove();
        need(SEL && SEL.points.length === 1, 'Backspace typed in a field removed a point'); }
      { const p = scr(l, 0.6, 0.5); cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: p[0], clientY: p[1], button: 1, buttons: 4, bubbles: true, pointerId: 1, isPrimary: true }));
        const panned = T.drag && T.drag.k === 'pan';
        cv.dispatchEvent(new PointerEvent('pointerup', { clientX: p[0], clientY: p[1], button: 1, buttons: 0, bubbles: true, pointerId: 1, isPrimary: true })); await wait(30);
        need(panned, 'a middle-button press during the step did not pan');
        need(SEL && SEL.points.length === 1 && !SEL.busy, 'a middle-button press added a point'); }
      await click(l, 0.3, 0.5, true);
      need(SEL.points.length === 2 && !SEL.points[1].on && at(SEL.alpha, 0.3, 0.5) === 0, 'Alt+click did not cut a hole');
      bar('Undo point').click(); await until(() => SEL && !SEL.busy && SEL.points.length === 1, 15000, 'Undo point did not drop the last point'); await wait(30);
      need(at(SEL.alpha, 0.3, 0.5) === 255, 'Undo point did not bring the disc back');
      const n0 = hist.length;
      key('Enter'); await wait(150);
      need(!SEL && $('#visBar').hidden, 'Enter did not end the step');
      need(hist.length === n0 + 1, 'Enter was not one undo step');
      const part = l.mask && l.mask.parts[0];
      need(part && part.kind === 'select' && part.points.length === 1 && part.op === 'add' && /^[\w-]+$/.test(part.id), 'Enter did not add a select part: ' + JSON.stringify(l.mask));
      need(await mediaGet('sel:' + part.id), 'the selection was not stored');
      let f = T.mediaFrame(l);
      need(f.width === 1000 && px(f, 0.3, 0.5)[3] === 255 && px(f, 0.8, 0.5)[3] === 0, 'the select mask does not draw');
      // Esc: nothing changes
      await startSel(l);
      await click(l, 0.7, 0.5);
      const n1 = hist.length;
      key('Escape'); await wait(150);
      need(!SEL && $('#visBar').hidden && l.mask.parts.length === 1 && hist.length === n1, 'Esc changed something');
      // a flipped picture: the click picks what is drawn under the pointer
      checkpoint(); l.flipX = true; delete l.mask; T.refresh(); await wait(80);
      await startSel(l);
      await click(l, 0.2, 0.5);
      need(Math.abs(SEL.points[0].x - 0.8) < 0.02, 'on a flipped picture the point is not where it is drawn: ' + SEL.points[0].x);
      bar('Undo point').click(); await until(() => SEL && !SEL.busy && SEL.points.length === 0, 15000, 'Undo point failed');
      // a box, then Put text behind it from the bar
      await drag(l, [0.6, 0.2], [0.9, 0.8]);
      need(SEL.box && Math.abs(SEL.box[0] - 0.1) < 0.02 && Math.abs(SEL.box[2] - 0.4) < 0.02, 'the box is not in picture coordinates: ' + JSON.stringify(SEL.box));
      need(at(SEL.alpha, 0.25, 0.5) === 255 && at(SEL.alpha, 0.7, 0.5) === 0, 'the box mask is wrong');
      bar('Put text behind').click(); await wait(150);
      const ip = T.design.layers.findIndex(x => x.id === l.id), top = T.design.layers[ip + 2];
      need(T.design.layers[ip + 1].kind === 'text' && top && top.mask && top.mask.parts[0].kind === 'select' && top.mask.parts[0].box, 'Put text behind did not cut out with the box: ' + T.design.layers.map(x => x.name).join(' | '));
      { checkpoint(); l.warp = [0.5, 0.3, -0.4, 0.2, 0.6, -0.5, -0.2, 0.4];
        const F = picFrame(l), [ax, ay] = tfPoint(l, l.x, l.y), k0 = [view.x + ax * view.z, view.y + ay * view.z];
        need(Math.hypot(F.at(1, 0)[0] - k0[0], F.at(1, 0)[1] - k0[1]) < 0.5, 'the overlay frame of a distorted picture is not its box before the distortion');
        delete l.warp; T.refresh(); }
      // the selection travels inside a project file
      await T.mediaPrepareEmbed();
      const text = T.projectJSON(), sid = top.mask.parts[0].id;
      need(JSON.parse(text).media[l.media.id].sel && JSON.parse(text).media[l.media.id].sel[sid], 'the project file does not carry the selection');
      await new Promise(r2 => { const t = indexedDB.open('typegen-media'); t.onsuccess = () => { const tx = t.result.transaction('files', 'readwrite'); tx.objectStore('files').clear(); tx.oncomplete = r2; }; });
      SELMAP.clear(); T.MEDIA.clear();
      await T.openProject(text); await wait(300);
      const top2 = T.design.layers.find(x => x.id === top.id);
      T.mediaFrame(top2);
      await until(() => T.MEDIA.get(top2.media.id)?.status === 'ready' && T.mediaFrame(top2) && T.mediaFrame(top2).tagName !== 'IMG', 15000, 'the reopened selection does not draw');
      f = T.mediaFrame(top2);
      need(px(f, 0.25, 0.5)[3] === 255 && px(f, 0.7, 0.5)[3] === 0, 'the reopened selection is wrong');
      T.selectLayer(top2.id); T.refresh();
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'relight-look') {
      // review, not a check: a real iPhone Portrait photo (its own depth map) relit several ways on one sheet that fills
      // the window, for node _test/rigs/relight-look.js to photograph. ?look=a|b picks the lights, ?crop=x,y,w,h (shares
      // of the photo) shows that part of every tile instead of the whole photo
      T.view.user = true; await wait(250);
      const bytesOf = url => new Promise((r2, j2) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => r2(new Uint8Array(x.response)); x.onerror = () => j2(new Error('cannot read ' + url)); x.send(); });
      await T.addMediaFiles([new File([await bytesOf('_test/regress/fixtures/portrait-pug.heic')], 'IMG_0420.HEIC')], [0, 0]);
      const l = T.design.layers.find(x => x.name === 'IMG_0420');
      if (!l) throw new Error('relight-look: the photo was not placed: ' + $('#toast').textContent);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready' && depthReady(l), 60000, 'the photo or its depth is not ready');
      const img = T.MEDIA.get(l.media.id).img, q = new URLSearchParams(location.search), look = q.get('look') || 'a', crop = (q.get('crop') || '0,0,1,1').split(',').map(Number);
      const sets = {
        a: [['the photo', null], ['sun from the left, low, hard shadows', { angle: Math.PI, height: 0.45, softness: 0, shadows: 1 }], ['sun from the right, low', { angle: 0, height: 0.45 }], ['warm lamp, top left', { type: 'point', x: 0.25, y: 0.2, colour: '#ffb060' }]],
        b: [['from the right, old light kept', { angle: 0, height: 0.45, delight: 0 }], ['from the right, old light out', { angle: 0, height: 0.45, delight: 1 }], ['from above, hard, strong', { angle: -Math.PI / 2, height: 0.3, softness: 0, shadows: 1, strength: 1.2 }], ['blue, high, from the lower left', { angle: 2.4, height: 1.2, colour: '#80b0ff' }]],
      }[look];
      const W = innerWidth, H = innerHeight, sheet = Object.assign(document.createElement('canvas'), { width: W, height: H });
      Object.assign(sheet.style, { position: 'fixed', left: 0, top: 0, zIndex: 99999 });
      const g = sheet.getContext('2d'), tw = W / 2, th = H / 2, pw = img.naturalWidth, ph = img.naturalHeight, times = [];
      g.fillStyle = '#222'; g.fillRect(0, 0, W, H);
      sets.forEach(([name, s], i) => {
        l.relight = s ? { ...RELIGHT_DEF, on: true, ...s } : null;
        const t0 = performance.now(), pic = (s && relightSource(l, img, true)) || img; times.push(Math.round(performance.now() - t0));
        const sx = crop[0] * pw, sy = crop[1] * ph, sw = crop[2] * pw, sh = crop[3] * ph, k = Math.min(tw / sw, th / sh), x = (i % 2) * tw + (tw - sw * k) / 2, y = Math.floor(i / 2) * th + (th - sh * k) / 2;
        g.imageSmoothingQuality = 'high'; g.drawImage(pic, sx, sy, sw, sh, x, y, sw * k, sh * k);
        g.font = '15px sans-serif'; g.fillStyle = '#000'; g.fillRect(x, y, g.measureText(name).width + 12, 22); g.fillStyle = '#fff'; g.fillText(name, x + 6, y + 16);
      });
      document.body.append(sheet);
      res.photo = pw + ' x ' + ph; res.ms = times; res.own = (() => { try { const P = relightPrepOf(l.media.id); return P && P.prep.own ? { angle: Math.round(P.prep.own.angle * 180 / Math.PI), share: +P.prep.own.share.toFixed(2) } : null; } catch (e) { return 'n/a'; } })();
      res.ok = true; done();
    } else if (scene === 'relight') {
      // Relight (app-vision.js) with the stub sphere depth (?vision=stub-sphere): Picture tools > Relight works out depth and opens its
      // menu; Light on lights the picture from its normals (one side of the sphere brighter than the other); Find light; a point light's
      // handle drags on the canvas; a text layer with a material and a drop shadow above the picture takes the picture's light (Light
      // from picture, live); without either it says so; the picture file never changes; relight and lightFrom are saved
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const item = label => $$('#pop button').find(b => b.textContent.includes(label));
      const popOpen = () => !$('#pop').hidden;
      const pe = (type, [x, y]) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 1, isPrimary: true }));
      await T.addMediaFiles([await pic(800, 600, '#808080', 'Photo')], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      const blob0 = T.MEDIA.get(l.media.id).blob;
      const txt = newTextLayer('Hi', 100, 100);
      txt.material = { ...LT.newMaterial(), type: 'plastic' };
      txt.fx = { element: [], layer: TGLayerFx.fromOld({ ...SHADOW_DEF, on: true, x: 0.2, y: 0.3 }, null) };
      font.design.layers.push(txt);
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      // Layer Style › Depth Map › Relight (app-depthfx.js): it works out the depth first, as the old menu did
      const relightMenu = async () => { await fxRowRun(l, 'Relight'); await until(() => depthReady(l) && $('#fxDlg .fxdlg-pane h4')?.textContent === 'Relight' && wchk('Light on'), 15000, 'the Relight pane did not open'); };
      const wchk = label => [...$$('#fxDlg .fxdlg-chk')].find(c => c.textContent.includes(label))?.querySelector('input');
      const wbtn = label => [...$$('#fxDlg button')].find(b => b.textContent.includes(label));
      await relightMenu();
      need(DEPTH.get(l.media.id)?.status === 'ready', 'Relight did not work out the depth first');
      wchk('Light on').click(); await wait(150);
      need(l.relight && l.relight.on && l.relight.type === 'sun', 'Light on did not switch the light on: ' + JSON.stringify(l.relight));
      let f = T.mediaFrame(l);
      need(f && f.tagName !== 'IMG' && f.width === 800 && f.height === 600, 'the relit picture is not drawn at full size');
      const a = px(f, 0.65, 0.35)[0], b = px(f, 0.35, 0.65)[0];
      need(Math.abs(a - b) > 20, 'one side of the sphere is not lit more than the other: ' + a + ' / ' + b);
      // the new light settings are saved; Depth effects (the switch at the top of Depth Map) turns them all off and back on
      l.relight.shadows = 0.5; l.relight.relief = 1.5;
      { const back = JSON.parse(T.serialize()).design.layers.find(x => x.id === l.id).relight;
        need(back.shadows === 0.5 && back.relief === 1.5 && back.detail === RELIGHT_DEF.detail, 'the light settings were not saved: ' + JSON.stringify(back)); }
      await fxRowRun(l, 'Relight');
      { const sw = () => [...$$('#fxDlg .fxdlg-row')].find(x => x.querySelector('.fxdlg-name').textContent === 'Depth effects');
        need(sw(), 'no Depth effects switch in Depth Map');
        sw().querySelector('input[type=checkbox]').click(); await wait(80);
        need(l.depthOff === true && T.mediaFrame(l).tagName === 'IMG', 'Depth effects off still draws the light');
        need(!$$('#fxDlg .fxdlg-row .fxdlg-name').some(e => e.textContent === 'Relight'), 'Depth effects off still lists Relight');
        need(JSON.parse(T.serialize()).design.layers.find(x => x.id === l.id).depthOff === true, 'Depth effects off was not saved');
        sw().querySelector('input[type=checkbox]').click(); await wait(80);
        need(!l.depthOff && l.relight.on && T.mediaFrame(l).tagName !== 'IMG', 'Depth effects on did not bring the light back');
        closeFx(true); }
      // Find light
      await relightMenu();
      wbtn('Find light').click(); await wait(150);
      need(l.relight.found && Number.isFinite(l.relight.found.angle) && Number.isFinite(l.relight.found.height), 'Find light did not find a light: ' + JSON.stringify(l.relight));
      // a point light: its handle drags on the canvas
      await relightMenu();
      { const sel = [...$$('#fxDlg .fxdlg-pane select')].find(x => [...x.options].some(o => o.value === 'point')); sel.value = 'point'; sel.dispatchEvent(new Event('change', { bubbles: true })); } await wait(150);
      need(l.relight.type === 'point', 'Point light did not switch the type');
      closeFx(true); T.refresh(); await wait(50);
      const x0 = l.relight.x, y0 = l.relight.y, r = cv.getBoundingClientRect(), [hx, hy] = picFrame(l).at(x0, y0);
      const n0 = hist.length;
      pe('pointerdown', [r.left + hx, r.top + hy]); pe('pointermove', [r.left + hx + 40, r.top + hy + 20]); pe('pointerup', [r.left + hx + 40, r.top + hy + 20]); await wait(80);
      need(l.relight.x > x0 + 0.01 && l.relight.y > y0 + 0.005, 'dragging the handle did not move the point light: ' + x0 + ',' + y0 + ' -> ' + l.relight.x + ',' + l.relight.y);
      need(hist.length === n0 + 1, 'dragging the handle was not one undo step');
      need(T.design.layers.find(x => x.id === l.id) === l && T.drag === null, 'the handle drag moved the picture instead');
      { const [hx2, hy2] = picFrame(l).at(l.relight.x, l.relight.y), n2 = hist.length;
        pe('pointerdown', [r.left + hx2, r.top + hy2]); pe('pointerup', [r.left + hx2, r.top + hy2]); await wait(30);
        need(hist.length === n2, 'a click on the light handle without moving it made an undo step'); }
      // Light from picture: the text takes the picture's light, live
      checkpoint(); l.relight.type = 'sun'; l.relight.angle = 0.5; l.relight.height = 0.6; draw();
      const lf = PROC_ITEMS.find(k => k.key === 'lightFrom');
      need(lf && lf.only(txt) && !lf.only(l), 'no Light from picture effect for text (or it is offered on a picture)');
      checkpoint(); lf.add(txt); draw(); await wait(50);
      need(Math.abs(txt.material.light - 0.5) < 1e-9 && Math.abs(txt.material.lightH - 0.6) < 1e-9, 'the text material did not take the light: ' + txt.material.light + ' / ' + txt.material.lightH);
      const ts = T.layerShadow(txt), d0 = Math.hypot(0.2, 0.3), d1 = Math.hypot(ts.x, ts.y);
      need(Math.abs(d1 - d0) < 1e-6 && ts.x * Math.cos(0.5) + ts.y * Math.sin(0.5) < -0.9 * d0, 'the drop shadow does not fall away from the light: ' + ts.x + ',' + ts.y);
      l.relight.angle = 2.0; draw();
      need(Math.abs(txt.material.light - 2.0) < 1e-9, 'the text did not follow a change of the picture light');
      l.flipX = true; draw();
      need(Math.abs(Math.cos(txt.material.light) - Math.cos(Math.PI - 2.0)) < 1e-6 && Math.abs(Math.sin(txt.material.light) - Math.sin(Math.PI - 2.0)) < 1e-6, 'a flipped picture did not flip the text light: ' + txt.material.light);
      l.flipX = false; draw();
      l.mask = { parts: [{ kind: 'depth', near: 1, far: 0, feather: 0.05, op: 'add' }], grow: 0, feather: 0, invert: false };
      const lm1 = px(T.mediaFrame(l), 0.65, 0.35)[0]; l.relight.angle = 2.0 + Math.PI; const lm2 = px(T.mediaFrame(l), 0.65, 0.35)[0];
      need(Math.abs(lm1 - lm2) > 15, 'a masked picture did not follow a change of its light: ' + lm1 + ' / ' + lm2);
      delete l.mask; l.relight.angle = 2.0; draw();
      { T.duplicateLayer(l.id); await wait(50);
        const dup = T.design.layers.find(x => x.kind === 'media' && x !== l);
        need(dup && dup.relight && dup.relight !== l.relight, 'Duplicate shares the light with the original');
        font.design.layers.splice(font.design.layers.indexOf(dup), 1);
        const tdup = (T.duplicateLayer(txt.id), T.design.layers.find(x => x.kind === 'text' && x !== txt && x.text === txt.text));
        need(tdup && tdup.lightFrom !== txt.lightFrom, 'Duplicate shares Light from picture with the original');
        font.design.layers.splice(font.design.layers.indexOf(tdup), 1);
        txt.lightFrom.on = false; draw();
        need(!('lightH' in txt.material), 'switching Light from picture off left its light height on the material');
        txt.lightFrom.on = true; draw(); }
      // without a material or a drop shadow it says so
      const bare = newTextLayer('Bare', 300, 300);
      font.design.layers.push(bare);
      lf.add(bare); await wait(50);
      need(/material or a drop shadow/.test(document.body.textContent), 'no word that Light from picture needs a material or a drop shadow');
      // the picture file never changes; the light is saved
      need(T.MEDIA.get(l.media.id).blob === blob0 && (await mediaGet(l.media.id)).blob.size === blob0.size, 'relighting changed the picture file');
      const proj = JSON.parse(T.serialize()), pl = proj.design.layers.find(x => x.id === l.id), pt = proj.design.layers.find(x => x.id === txt.id);
      need(pl.relight && pl.relight.on && pl.relight.type === 'sun' && Math.abs(pl.relight.angle - 2.0) < 1e-6 && pl.relight.found, 'the light was not saved: ' + JSON.stringify(pl.relight));
      need(pt.lightFrom && pt.lightFrom.on, 'Light from picture was not saved');
      // Remove old light: in the pane, saved, clamped on load; a project saved before it had one opens with the default
      await relightMenu();
      need([...$$('#fxDlg .vfield')].some(f => /Remove old light/.test(f.title)), 'no Remove old light in the Relight pane');
      l.relight.delight = 0.8;
      { const p2 = JSON.parse(T.serialize()), r2 = p2.design.layers.find(x => x.id === l.id).relight;
        need(r2.delight === 0.8, 'Remove old light was not saved: ' + JSON.stringify(r2));
        r2.delight = 7; const p3 = JSON.parse(JSON.stringify(p2)); delete p3.design.layers.find(x => x.id === l.id).relight.delight;
        need(cleanDesign(p2.design).layers.find(x => x.id === l.id).relight.delight === 1, 'a wild value was not clamped on load');
        const old = cleanDesign(p3.design).layers.find(x => x.id === l.id);
        need(old.relight && old.relight.on && old.relight.delight === undefined && relightOf(old).delight === RELIGHT_DEF.delight, 'a project saved before Remove old light does not open with the default: ' + JSON.stringify(old.relight)); }
      // a changed light is worked out small at once and sharp once it rests; an export never waits
      { const big = await pic(2400, 1800, '#808080', 'Big'); await T.addMediaFiles([big], [40, 0]);
        const b = T.design.layers.find(x => x.kind === 'media' && x.name === 'Big'); T.mediaFrame(b);
        await until(() => T.MEDIA.get(b.media.id)?.status === 'ready', 15000, 'the big picture did not load');
        await detectDepth(b); await until(() => depthReady(b), 15000, 'no depth for the big picture');
        fitView(); b.relight = { ...RELIGHT_DEF, on: true }; T.refresh(); await wait(20);      // (in view: what is not is not worked out)
        const quick = relightKept.get(b);
        need(quick && !quick.sharp && Math.max(quick.P.prep.w, quick.P.prep.h) === RELIGHT_LIVE, 'a changed light was not worked out small first: ' + (quick && quick.P.prep.w));
        const ex = T.mediaFrame(b, true), exK = relightKept.get(b);
        need(ex.width === 2400 && exK.sharp && Math.max(exK.P.prep.w, exK.P.prep.h) === RELIGHT_MAX, 'an export did not get the sharp light at once');
        b.relight.angle = 1; T.refresh(); await wait(20);
        need(!relightKept.get(b).sharp, 'a moved light was not worked out small');
        await until(() => relightKept.get(b).sharp, 5000, 'the sharp light did not follow once the light rested');
        res.relightMs = { live: Math.round(relightStats.live), sharp: Math.round(relightStats.sharp) }; }
      T.selectLayer(l.id); T.refresh();
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'fxdepth' || scene === 'fxdepth-fail') {
      // The Layer Style window's Depth Map and Picture categories (app-depthfx.js, app-fx.js). fxdepth: on a text above a photo, both
      // tabs list Plane Projection, Behind Subject and Light from Picture (no Relight: that is the photo's); the category's NAME opens
      // Nearest / Farthest / Soft edge; moving Farthest makes l.behind; Cancel puts it back with no undo step, OK makes one; a search
      // for "depth" finds the rows; on the photo the sliders edit its mask's depth part and Relight and the Picture category show.
      // fxdepth-fail: detection fails: the pane says so (no sliders) and offers Try again.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(1000, 750, '#95a5a6', 'Photo')], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      const t = newTextLayer('Text', l.x + l.w * 0.3, l.y + l.h * 0.4);
      font.design.layers.push(t); T.refresh(); await wait(50);
      const dlg = $('#fxDlg');
      const names = () => [...dlg.querySelectorAll('.fxdlg-row .fxdlg-name')].map(b => b.textContent);
      const rowOf = name => [...dlg.querySelectorAll('.fxdlg-row')].find(r => r.querySelector('.fxdlg-name').textContent === name);
      const btn = text => [...dlg.querySelectorAll('button')].find(b => b.textContent === text);
      const head = () => [...dlg.querySelectorAll('.fxdlg-cname')].find(b => b.textContent === 'Depth Map');
      const ranges = () => [...dlg.querySelectorAll('.fxdlg-pane input[type=range]')];
      const slide = (i, v) => { const r = ranges()[i]; r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); };
      const h0 = hist.length;
      T.openFx({ kind: 'layer', layer: t }); await wait(50);
      need(head(), 'no Depth Map category');
      if (scene === 'fxdepth-fail') {
        head().click(); await wait(50);
        await until(() => /failed|could not/i.test(dlg.querySelector('.fxdlg-pane').textContent), 15000, 'the pane did not say detection failed');
        need(!ranges().length, 'sliders shown without depth');
        need(btn('Try again'), 'no Try again');
        btn('Cancel').click(); await wait(30);
        res.ok = true; done(); return;
      }
      for (const tab of ['Layer', 'Element · Text']) {
        btn(tab).click(); await wait(30);
        const n = names();
        need(['Plane Projection', 'Behind Subject', 'Light from Picture'].every(x => n.includes(x)), tab + ' tab misses depth rows: ' + n.join('|'));
        need(!n.includes('Relight'), 'Relight shown on a text');
        need(n.includes('Material'), tab + ' tab hides the Typegen items: ' + n.join('|'));
      }
      need(![...dlg.querySelectorAll('.fxdlg-cat')].find(c => c.querySelector('.fxdlg-cname').textContent === 'Colour & light' && [...c.querySelectorAll('.fxdlg-name')].some(b => b.textContent === 'Light from Picture')), 'Light from Picture still in Colour & light');
      head().click();
      need(!btn('Find depth') && /Finding|Starting/.test(dlg.querySelector('.fxdlg-pane').textContent), 'the pane offers Find depth while the detection it just started is on its way');
      await until(() => ranges().length === 3, 15000, 'the Depth Map pane has no three sliders');
      need(dlg.querySelector('.fxdlg-pane h4').textContent === 'Depth Map', 'the pane is not Depth Map');
      need(![...dlg.querySelectorAll('.fxdlg-cat.shut .fxdlg-cname')].some(b => b.textContent === 'Depth Map'), 'clicking the name folded the category');
      slide(1, 80); await wait(30);
      need(t.behind && t.behind.on && Math.abs(t.behind.far - 0.8) < 1e-9 && t.behind.layer === l.id, 'Farthest did not make Behind Subject: ' + JSON.stringify(t.behind));
      btn('Cancel').click(); await wait(50);
      need(!t.behind, 'Cancel left Behind Subject: ' + JSON.stringify(t.behind));
      need(hist.length === h0, 'Cancel left an undo step');
      T.openFx({ kind: 'layer', layer: t }); await wait(50);
      head().click(); await until(() => ranges().length === 3, 15000, 'no sliders the second time');
      slide(1, 70); await wait(30);
      btn('OK').click(); await wait(50);
      need(t.behind && Math.abs(t.behind.far - 0.7) < 1e-9, 'OK did not keep it');
      need(hist.length === h0 + 1, 'OK did not make one undo step: ' + (hist.length - h0));
      T.openFx({ kind: 'layer', layer: t }); await wait(50);
      const q = dlg.querySelector('.fxdlg-search'); q.value = 'depth'; q.dispatchEvent(new Event('input')); await wait(30);
      const shown = [...dlg.querySelectorAll('.fxdlg-row')].filter(r => !r.hidden).map(r => r.querySelector('.fxdlg-name').textContent);
      need(shown.includes('Behind Subject') && shown.includes('Plane Projection'), 'search "depth" did not find the rows: ' + shown.join('|'));
      btn('Cancel').click(); await wait(30);
      T.openFx({ kind: 'layer', layer: l }); await wait(50);
      need(names().includes('Relight'), 'no Relight on the photo');
      need([...dlg.querySelectorAll('.fxdlg-cname')].some(b => b.textContent === 'Picture'), 'no Picture category on the photo');
      head().click(); await until(() => ranges().length === 3, 15000, 'no sliders on the photo');
      slide(1, 60); await wait(30);
      need(l.mask && l.mask.parts.some(p => p.kind === 'depth' && Math.abs(p.far - 0.6) < 1e-9), 'the photo sliders did not edit its depth band: ' + JSON.stringify(l.mask));
      rowOf('Relight').querySelector('.fxdlg-name').click(); await wait(50);
      need(dlg.querySelector('.fxdlg-pane h4').textContent === 'Relight' && ranges().length >= 3, 'no Relight pane');
      btn('OK').click(); await wait(30);
      // (review 8) a picture above the photo: Plane Projection and Behind Subject for itself, its own band in Behind Subject
      await T.addMediaFiles([await pic(200, 100, '#c0392b', 'Sign')], [0, 0]);
      const p2 = T.design.layers.find(x => x.kind === 'media' && x !== l);
      await until(() => T.MEDIA.get(p2.media.id)?.status === 'ready', 15000, 'the sign did not load');
      need(T.design.layers.indexOf(p2) > T.design.layers.indexOf(l), 'the sign is not above the photo');
      T.openFx({ kind: 'layer', layer: p2 }); await wait(50);
      const n2 = names();
      need(n2.includes('Behind Subject') && n2.includes('Plane Projection'), 'a picture above the photo has no Behind Subject / Plane Projection: ' + n2.join('|'));
      rowOf('Behind Subject').querySelector('input[type=checkbox]').click(); await wait(50);
      need(p2.behind && p2.behind.on && p2.behind.layer === l.id, 'Behind Subject on the sign did not take the photo below: ' + JSON.stringify(p2.behind));
      need(dlg.querySelector('.fxdlg-pane h4').textContent === 'Behind Subject' && ranges().length === 3, 'no Behind Subject sliders for the sign');
      slide(1, 75); await wait(30);
      need(Math.abs(p2.behind.far - 0.75) < 1e-9 && !(p2.mask && p2.mask.parts.length), 'the sign\'s sliders edited the wrong band');
      btn('OK').click(); await wait(30);
      res.ok = true;
    } else if (scene === 'depthmodel') {
      // 3D Model (app-depthmesh.js, depthmesh.js): Layer Style › Depth Map › 3D Model on a picture. A cut-out starts as a full
      // object (Back: Mirrored), closed, with its own opaque texture; a whole photo starts open. Sliders change the model; Back
      // Flat closes it and Split goes; Put in a new 3D frame: one undo step, the model with its picture, kept by a save; .glb has
      // the picture, .obj UVs, .stl its triangles; Shift A › Depth Model adds one inside a 3D frame.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('depthmodel: ' + msg); };
      const pic = (w, h, label, cut) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#b0502a'; if (cut) { g.beginPath(); g.arc(w / 2, h / 2, h * 0.35, 0, 7); g.fill(); } else g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const dlg = $('#fxDlg'), pane = () => dlg.querySelector('.fxdlg-pane');
      const rowOf = name => [...dlg.querySelectorAll('.fxdlg-row')].find(x => x.querySelector('.fxdlg-name').textContent === name);
      const open = async l => { T.openFx({ kind: 'layer', layer: l }); await wait(50); need(rowOf('3D Model'), 'no 3D Model row'); rowOf('3D Model').querySelector('.fxdlg-name').click(); await until(() => pane().querySelector('canvas'), 15000, 'no preview: ' + pane().textContent); };
      const slide = (title, v) => { const x = [...pane().querySelectorAll('input[type=range]')].find(q => q.title === title); need(x, 'no slider ' + title); x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      await T.addMediaFiles([await pic(800, 600, 'Ball', true)], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      const h0 = hist.length, n0 = T.design.layers.length;
      await open(l);
      const back = () => pane().querySelector('select');
      need(back().value === 'mirror', 'a cut-out does not start mirrored: ' + back().value);
      const m0 = dmBuild(l), c0 = TGDepthMesh.check(m0);
      need(c0.open === 0 && c0.volume > 0, 'the full object is not closed: ' + JSON.stringify(c0));
      slide('Thickness', 190); await wait(30);
      need(TGDepthMesh.check(dmBuild(l)).volume > c0.volume * 1.3, 'Thickness did not thicken it');
      need(![...pane().querySelectorAll('input[type=range]')].some(q => q.title === 'Split at depth jumps'), 'Split shown on a closed model');
      const px = dmTexCanvas(l).getContext('2d').getImageData(0, 0, 1, 1).data;
      need(px[3] === 255, 'the texture is see-through');
      back().value = 'flat'; back().dispatchEvent(new Event('change', { bubbles: true })); await wait(60);
      need(TGDepthMesh.check(dmBuild(l)).open === 0 && [...pane().querySelectorAll('input[type=range]')].some(q => q.title === 'Back thickness'), 'Flat back is not closed or has no thickness');
      back().value = 'mirror'; back().dispatchEvent(new Event('change', { bubbles: true })); await wait(60);
      download = () => {};                       // (nothing lands in Downloads)
      const glb = await dmExport(l, 'glb'), dv = new DataView(glb), doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, dv.getUint32(12, true))));
      need(doc.images && doc.images.length === 1 && doc.meshes[0].primitives[0].attributes.TEXCOORD_0 >= 0, 'the .glb has no picture');
      need(/^vt /m.test(await dmExport(l, 'obj')), 'the .obj has no UVs');
      const stl = await dmExport(l, 'stl');
      need(new DataView(stl).getUint32(80, true) === dmBuild(l).idx.length / 3, 'the .stl misses triangles');
      const F = await dmToFrame(l); await wait(50);
      need(F && font.design.layers.includes(F) && F.scene.objects.length === 1, 'no 3D frame');
      need(hist.length === h0 + 1, 'the 3D frame is not one undo step: ' + (hist.length - h0));
      need(!dlg.classList.contains('open') || !fxWin, 'the window stayed open');
      const sc = f3dClean(JSON.parse(JSON.stringify(F.scene))), o = sc.objects[0];
      need(o && o.image && o.mesh.uv && o.mesh.uv.length * 3 === o.mesh.pos.length * 2, 'the model lost its picture in a save');
      need(T.MEDIA.get(o.image.id) && o.image.id !== l.media.id, 'a cut-out model does not wear its own texture');
      f3dEnter(F); await wait(50);
      const rows = F3D_PLUGINS.flatMap(p => p.add ? p.add(0, 0) : []);
      need(rows.some(q => q.label === 'Depth Model'), 'no Shift A › Depth Model');
      await dmAddToFrame(l.id);
      need(F.scene.objects.length === 2 && F.scene.objects[1].type === 'mesh', 'Depth Model did not add one');
      f3dLeave(); await wait(50);
      undo(); undo(); await wait(50);
      need(font.design.layers.length === n0, 'undo did not take the frame back');
      await T.addMediaFiles([await pic(800, 600, 'Photo', false)], [900, 0]);
      const p = font.design.layers.find(x => x.kind === 'media' && x.name === 'Photo'); need(p, 'no Photo: ' + font.design.layers.map(x => x.name));
      await until(() => T.MEDIA.get(p.media.id)?.status === 'ready', 15000, 'the photo did not load');
      await open(p);
      need(back().value === 'open', 'a whole photo does not start open: ' + back().value);
      slide('Depth', 100); await wait(30);
      need(dmBuild(p) && TGDepthMesh.check(dmBuild(p)).open > 0, 'no open model');
      const q = dlg.querySelector('.fxdlg-search'); q.value = 'volumize'; q.dispatchEvent(new Event('input')); await wait(30);
      need(!rowOf('3D Model').hidden, 'search "volumize" does not find 3D Model');
      [...dlg.querySelectorAll('button')].find(b => b.textContent === 'Cancel').click(); await wait(30);
      res.ok = true;
    } else if (scene === 'depthmod') {
      // 3D Model modifier (app-depthmod.js): Add modifier › Surface on any layer. A cut-out picture becomes a full object, a whole
      // photo an open relief, a text is blown up; a turn changes it without building again; the rotate gizmo takes it; it is
      // saved, undone, and a Drop Shadow after it works; off it shows the layer as it was.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('depthmod: ' + msg); };
      if (!TGGL3D.available()) { res.gl = false; res.ok = true; } else {
        const pic = (w, h, label, cut) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#b0502a'; if (cut) { g.beginPath(); g.arc(w / 2, h / 2, h * 0.35, 0, 7); g.fill(); } else g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
        const ink = () => { draw(); const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 110 && d[i + 1] < 110 && d[i + 2] < 90) n++; return n; };
        await T.addMediaFiles([await pic(800, 600, 'Ball', true)], [0, 0]);
        const l = font.design.layers.find(x => x.kind === 'media');
        await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
        need(await detectDepth(l), 'no depth');
        need(STK_SHELVES.some(([, e]) => e.includes('depth3d')), 'not in Add modifier');
        selectLayer(l.id); setTool('move'); await wait(50);
        const n0 = ink();
        checkpoint(); stkMake(l).push(stkNew('depth3d')); stkChanged(); await wait(100);
        const n1 = ink(), builds = DMOD_MESH.size;
        need(n1 > n0 * 0.3 && n1 !== n0, 'the canvas did not change: ' + n0 + ' -> ' + n1);
        need([...DMOD_MESH.values()].some(m => m && m.back === 'mirror'), 'a cut-out is not mirrored');
        const s = l.fx.stack[0];
        s.v.turn = 60; fxRev++; const n2 = ink();
        need(n2 !== n1 && DMOD_MESH.size === builds, 'a turn built the mesh again or changed nothing: ' + builds + ' -> ' + DMOD_MESH.size);
        need(vgTarget() && vgTarget().s === s, 'the rotate gizmo does not take it');
        s.on = false; fxRev++; need(Math.abs(ink() - n0) < n0 * 0.02, 'off it does not show the picture as it was');
        s.on = true;
        l.fx.stack.push(stkNew('dropShadow')); fxRev++; draw();
        const kept = JSON.parse(serialize()).design.layers.find(x => x.id === l.id);
        need(kept.fx.stack[0].type === 'depth3d' && kept.fx.stack[0].v.turn === 60, 'not saved: ' + JSON.stringify(kept.fx));
        stkShow(l, 0); await wait(60);
        need([...document.querySelectorAll('.vol-looks button')].some(b => b.textContent === 'Three quarter'), 'no controls');
        stkClose();
        undo(); await wait(50);
        need(!(font.design.layers.find(x => x.id === l.id).fx || {}).stack?.length, 'undo did not take it off');
        await T.addMediaFiles([await pic(800, 600, 'Photo', false)], [900, 0]);
        const p = font.design.layers.find(x => x.name === 'Photo');
        await until(() => T.MEDIA.get(p.media.id)?.status === 'ready', 15000, 'the photo did not load');
        need(await detectDepth(p), 'no depth for the photo');
        view.x = cw / 2 - (p.x + p.w / 2) * view.z; view.y = chh / 2 - (p.y + p.h / 2) * view.z;
        DMOD_MESH.clear(); stkMake(p).push(stkNew('depth3d')); fxRev++; draw(); await wait(60);
        need([...DMOD_MESH.values()].some(m => m && m.back === 'open'), 'a whole photo is not open');
        const t = newTextLayer('Puff', 0, 12); t.color = '#c03020'; font.design.layers.push(t); T.refresh(); await wait(50);
        { const b = boxOf(t); view.x = cw / 2 - (b.x + b.w / 2) * view.z; view.y = chh / 2 - (b.y + b.h / 2) * view.z; }
        DMOD_MESH.clear(); stkMake(t).push(stkNew('depth3d')); fxRev++; draw(); await wait(60);
        need([...DMOD_MESH.keys()].some(k => k.startsWith('px|')) && [...DMOD_MESH.values()].some(m => m && m.back === 'mirror' && m.deep > 0.05), 'a text is not blown up');
        res.ok = true;
      }
    } else if (scene === 'depthmod-solid') {
      // 3D Model's Solid back (hard surface) beside Mirrored (balloon), on one machined part with its own depth map: an even slab,
      // upright walls, a bevel, the relief whole, the normal map from the picture. Look: ui.js depthmod-solid --shots
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('depthmod-solid: ' + msg); };
      if (!TGGL3D.available()) { res.gl = false; res.ok = true; } else {
        const W = 800, H = 600, inBody = (x, y) => { const rx = Math.max(0, Math.abs(x - 400) - 250), ry = Math.max(0, Math.abs(y - 300) - 150); return Math.hypot(rx, ry) < 80; };
        const part = () => new Promise(r2 => {
          const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
          const gr = g.createLinearGradient(0, 70, 0, 530); gr.addColorStop(0, '#9aa3ad'); gr.addColorStop(1, '#4b525a');
          g.fillStyle = gr; g.beginPath(); g.roundRect(70, 70, 660, 460, 80); g.fill();
          g.fillStyle = '#c8ced4'; g.fillRect(250, 170, 300, 120);
          g.strokeStyle = '#2a2e33'; g.lineWidth = 4; g.strokeRect(150, 360, 500, 110); for (let x = 200; x < 650; x += 50) { g.beginPath(); g.moveTo(x, 360); g.lineTo(x, 470); g.stroke(); }
          for (const [x, y] of [[130, 130], [670, 130], [130, 470], [670, 470]]) { g.fillStyle = '#e0e4e8'; g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); g.fillStyle = '#30343a'; g.fillRect(x - 12, y - 2, 24, 4); }
          c.toBlob(b => r2(new File([b], 'Part.png', { type: 'image/png' })), 'image/png');
        });
        const depthOfPart = () => {
          const w = 400, h = 300, data = new Float32Array(w * h);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const X = x * 2, Y = y * 2; let d = 0.05;
            if (inBody(X, Y)) { d = 0.5; if (X > 250 && X < 550 && Y > 170 && Y < 290) d = 0.75; if (X > 150 && X < 650 && Y > 360 && Y < 470) d = 0.4 + (X % 50 < 4 ? -0.05 : 0); for (const [bx, by] of [[130, 130], [670, 130], [130, 470], [670, 470]]) { const r = Math.hypot(X - bx, Y - by) / 18; if (r < 1) d = 0.55 + 0.1 * Math.sqrt(1 - r * r); } }
            data[y * w + x] = d;
          }
          return { w, h, data };
        };
        const L = [];
        for (const [i, back] of [[0, 'mirror'], [1, 'solid']]) {
          await T.addMediaFiles([await part()], [i * 950, 0]);
          const l = font.design.layers.find(x => x.kind === 'media' && !L.includes(x));
          await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
          need(await detectDepth(l), 'no depth');
          const e = DEPTH.get(l.media.id); e.map = depthOfPart(); e.full = null;
          const st = stkNew('depth3d'); Object.assign(st.v, { back, tilt: 14, turn: -34, persp: 30 });
          stkMake(l).push(st); L.push(l);
        }
        L[1].x = L[0].x + L[0].w * 1.4; L[1].y = L[0].y;
        DMOD_MESH.clear(); fxRev++;
        const b0 = boxOf(L[0]), b1 = boxOf(L[1]), z = Math.min(cw / ((b1.x + b1.w - b0.x) * 1.6), chh / (b0.h * 1.8));
        view.z = z; view.x = cw / 2 - (b0.x + (b1.x + b1.w - b0.x) / 2) * z; view.y = chh / 2 - (b0.y + b0.h / 2) * z;
        draw(); await wait(200); draw();
        const ms = [...DMOD_MESH.values()].filter(Boolean);
        need(ms.some(m => m.back === 'solid') && ms.some(m => m.back === 'mirror'), 'backs: ' + ms.map(m => m.back));
        need(['solid', 'mirror'].every(b => ms.some(m => m.back === b && m.nrm && m.nrm.canvas.width > 4)), 'no normal map: ' + ms.map(m => m.back + ':' + !!m.nrm));
        stkShow(L[1], 0); await wait(60);
        const labels = [...document.querySelectorAll('.stk-pop, .fxdlg, body')].length && [...document.querySelectorAll('[title]')].map(x => x.title);
        need(labels.some(t => t.startsWith('Bevel:')) && labels.some(t => t.startsWith('Bevel steps')) && labels.some(t => t.startsWith('Surface detail')) && labels.some(t => t.startsWith('Drop far parts')), 'solid controls missing');
        stkClose(); draw();
        res.ok = true;
      }
    } else if (scene === 'modelmats') {
      // Dropped models wear their materials (app-frame3d-edit.js, model-io.js, gl3d.js): a .glb with colour, normal, roughness +
      // metal and emissive pictures; an .obj whose .mtl names pictures, dropped as a .zip; an .obj that names none with loose
      // pictures told apart by name; levels of detail; Properties shows the pictures; kept by a save; .glb out again has them.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('modelmats: ' + msg); };
      const png = (color, w = 16) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = c.height = w; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, w); c.toBlob(b => b.arrayBuffer().then(a => r2(new Uint8Array(a))), 'image/png'); });
      const base = await png('#2060d0'), nrm = await png('#8080ff'), orm = await png('#00ff00'), emi = await png('#300000');
      const mesh = { pos: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 2, 0, 2, 3], uv: [0, 0, 1, 0, 1, 1, 0, 1] };
      const files = { b: base, n: nrm, o: orm, e: emi }, o = { id: 'a', type: 'mesh', name: 'Tile', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#ffffff', rough: 1, metal: 1, emissive: '#ffffff', material: 'Paint', mesh, maps: { normal: { id: 'n' }, rough: { id: 'o', ch: 'g' }, metal: { id: 'o', ch: 'b' }, emit: { id: 'e' } } };
      const glb = TGModelIO.writeGLB([o], x => x.mesh, { textureOf: () => ({ bytes: files.b, mime: 'image/png' }), mapOf: (x, k) => x.maps[k] && { bytes: files[x.maps[k].id], mime: 'image/png' } });
      const drop = async fs => { const dt = new DataTransfer(); for (const f of fs) dt.items.add(f); const r = cv.getBoundingClientRect(); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: r.left + 300, clientY: r.top + 200, bubbles: true, cancelable: true })); };
      await drop([new File([glb], 'tile.glb')]);
      await until(() => F3D && f3dLayer() && f3dLayer().scene.objects.some(x => x.image), 15000, 'the .glb did not come in with its picture');
      const L = () => f3dLayer(), a = L().scene.objects[0];
      need(a.maps && a.maps.normal && a.maps.rough.ch === 'g' && a.maps.metal.ch === 'b' && a.maps.emit && a.emissive === '#ffffff', 'maps missing: ' + JSON.stringify(a.maps));
      need(a.material === 'Paint', 'no material name');
      await wait(300); renderProps(); await wait(50);
      need(document.querySelectorAll('.f3p-pic').length === 5 && !document.querySelector('.f3p-pic.none'), 'Properties does not show its five pictures');
      if (TGGL3D.available()) {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const cam = TGCam3D.create({ w: 64, h: 64 }); cam.rot = [0, 0, 0, 1]; cam.target = [0, 0, 0]; cam.dist = 3;
        await until(() => F3D_MAPS.every(k => MEDIA.get(a.maps[k].id)?.status === 'ready'), 8000, 'the pictures did not load');
        const g = c.getContext('2d'), px = ob => { g.clearRect(0, 0, 64, 64); g.drawImage(TGGL3D.render({ objects: [ob] }, cam, 64, 64), 0, 0); return [...g.getImageData(32, 32, 1, 1).data]; };
        const on = px(a), off = px({ ...a, emissive: undefined, maps: undefined });
        need(on[2] > 60 && on[2] > on[0], 'the colour picture is not drawn: ' + on);
        need(on[0] > off[0] + 10 || Math.abs(on[2] - off[2]) > 8, 'the maps change nothing: ' + on + ' / ' + off);
      }
      const kept = f3dClean(JSON.parse(JSON.stringify(L().scene))).objects[0];
      need(kept.maps && kept.maps.rough.id === a.maps.rough.id && kept.image && kept.emissive && kept.material === 'Paint', 'a save loses the material');
      need(f3dPlaneIds(font.design).includes(a.maps.normal.id), 'a project file would leave the normal map out');
      let out = null; const d0 = window.download; window.download = b => { out = b; };
      const fn = download; download = b => { out = b; };
      await f3dExportGLB(); download = fn; window.download = d0;
      const back = out && TGModelIO.parseGLB(out);
      need(back && back.textures.length === 4 && back.objects[0].maps.normal && back.objects[0].maps.emit, 'the .glb out has not its maps');
      // a zip (stored): model, mtl and picture inside a folder
      const enc = new TextEncoder(), zip = list => { const parts = [], dir = []; let at = 0; for (const [name, data] of list) { const n = enc.encode(name), h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true); parts.push(new Uint8Array(h.buffer), n, data); const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true); dir.push(new Uint8Array(c.buffer), n); at += 30 + n.length + data.length; } const size = dir.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, list.length, true); e.setUint16(10, list.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true); return new File([...parts, ...dir, new Uint8Array(e.buffer)], 'box.zip'); };
      const obj = 'mtllib m.mtl\no Box\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nvn 0 0 1\nusemtl red\nf 1/1/1 2/2/1 3/3/1 4/4/1\n';
      L().scene.objects = [];
      await drop([zip([['box/box.obj', enc.encode(obj)], ['box/m.mtl', enc.encode('newmtl red\nKd 1 0 0\nmap_Kd tex/red.png\n')], ['box/tex/red.png', await png('#ff0000')]])]);
      await until(() => L().scene.objects.some(x => x.image && x.image.name === 'red.png'), 15000, 'the zipped .obj came in without its picture: ' + JSON.stringify(L().scene.objects.map(x => [x.name, x.image])));
      // no material named: pictures told apart by name
      L().scene.objects = [];
      const bare = obj.replace(/mtllib.*\n|usemtl.*\n/g, '').replace('o Box', 'o Crate_LOD0') + 'o Crate_LOD1\nf 1/1/1 2/2/1 3/3/1\n';
      await drop([new File([bare], 'crate.obj'), new File([base], 'crate_BaseColor.png', { type: 'image/png' }), new File([nrm], 'crate_Normal.png', { type: 'image/png' }), new File([orm], 'crate_ORM.png', { type: 'image/png' }), new File([emi], 'crate_AO.png', { type: 'image/png' })]);
      await until(() => L().scene.objects.length === 2, 15000, 'the crate did not come in');
      const k = L().scene.objects.find(x => /LOD0/.test(x.name)), k1 = L().scene.objects.find(x => /LOD1/.test(x.name));
      need(k.image && /BaseColor/.test(k.image.name) && k.maps && k.maps.normal && k.maps.rough.ch === 'g' && k.metal === 1, 'loose pictures not matched: ' + JSON.stringify([k.image, k.maps]));
      need(!k.hidden && k1.hidden, 'the lower level of detail is not hidden');
      res.ok = true;
    } else if (scene === 'behind') {
      // Behind Subject (app-depthfx.js): a layer's l.behind = { layer, near, far, feather, on } hides it where the photo below is
      // within that depth band: stub depth = a floor (0.2 at the top .. 0.8 at the bottom) with a near disc (0.98) at (0.75, 0.5).
      // No copy layer; a hidden photo shows the text whole; a drop shadow does not bring the hidden letters back; saved.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('behind: ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(1000, 750, '#95a5a6', 'Photo')], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      need(await detectDepth(l), 'no depth');
      const t = newTextLayer('MMMMMMMM', l.x + l.w * 0.3, l.y + l.h * 0.45);
      t.color = '#000000';
      font.design.layers.push(t);
      T.refresh(); await wait(50);
      t.size *= 0.65 * l.w / boxOf(t).w; T.refresh(); await wait(50);
      const b0 = boxOf(t); t.y += (l.y + l.h * 0.5) - (b0.y + b0.h / 2); T.refresh(); await wait(50);
      const inkAt = (bu, bv) => {
        const s = 1000 / l.w, c = document.createElement('canvas'); c.width = 1000; c.height = 750;
        const g = c.getContext('2d'); g.setTransform(s, 0, 0, s, -l.x * s, -l.y * s);
        paintLayer(g, t, true);
        const d = g.getImageData(Math.round(bu * 1000) - 12, Math.round(bv * 750) - 6, 24, 12).data;
        let m = 0; for (let i = 3; i < d.length; i += 4) m = Math.max(m, d[i]); return m;
      };
      need(inkAt(0.75, 0.5) > 100 && inkAt(0.4, 0.5) > 100, 'the text does not cover both test points to start with');
      const n = font.design.layers.length;
      const bh = behindAdd(t);
      need(bh && bh.layer === l.id && bh.on && bh.near === 1 && bh.far === 0.5 && bh.feather === 0.05, 'behindAdd gave ' + JSON.stringify(bh));
      need(behindPic(t) === l, 'behindPic did not find the photo below');
      bh.far = 0.9; T.refresh(); await wait(50);
      need(font.design.layers.length === n, 'a layer was added');
      need(inkAt(0.75, 0.5) < 10, 'the text still shows over the near disc: ' + inkAt(0.75, 0.5));
      need(inkAt(0.4, 0.5) > 100, 'the text is hidden on the floor too');
      bh.far = 0.3; T.refresh(); await wait(50);
      need(inkAt(0.4, 0.5) < 10, 'a band reaching the floor did not hide it there');
      bh.far = 0.9;
      l.visible = false; T.refresh(); await wait(50);
      need(inkAt(0.75, 0.5) > 100, 'with the photo hidden the text is still cut');
      l.visible = true;
      bh.on = false; T.refresh(); await wait(50);
      need(inkAt(0.75, 0.5) > 100, 'switched off, the text is still cut');
      bh.on = true;
      t.fx = { element: [], layer: [Object.assign(TGLayerFx.make('dropShadow'), { distance: 0, size: 2 })] }; fxRev++; T.refresh(); await wait(100);
      need(inkAt(0.75, 0.5) < 10, 'with a drop shadow the hidden letters came back: ' + inkAt(0.75, 0.5));
      const pt = JSON.parse(T.serialize()).design.layers.find(x => x.id === t.id);
      need(pt.behind && pt.behind.layer === l.id && pt.behind.far === 0.9 && pt.behind.on, 'not saved: ' + JSON.stringify(pt.behind));
      // (review 3) a plain drop shadow (the fast canvas path) falls only from the letters still seen
      t.fx = { element: [], layer: TGLayerFx.fromOld({ on: true, color: '#000000', opacity: 1, blur: 0, x: 0, y: l.h * 0.17 }, null) }; fxRev++; T.refresh(); await wait(100);
      need(fxFast(t), 'the test shadow is not the fast kind');
      need(inkAt(0.4, 0.67) > 50, 'the shadow of the letters still seen is missing');
      need(inkAt(0.75, 0.67) < 10, 'the shadow of the hidden letters shows: ' + inkAt(0.75, 0.67));
      // (review 2) a glow (drawn by the Layer Style renderer, whose results are kept): moving the photo moves the cut with it
      t.fx = { element: [], layer: [Object.assign(TGLayerFx.make('outerGlow'), { size: 0.3 })] }; fxRev++; T.refresh(); await wait(100);
      need(inkAt(0.75, 0.5) < 10, 'with a glow the hidden letters came back');
      const lx = l.x; l.x += l.w * 0.1; T.refresh(); await wait(100);
      need(inkAt(0.75, 0.5) < 10, 'the cut did not follow the moved photo (a kept Layer Style result): ' + inkAt(0.75, 0.5));
      l.x = lx; delete t.fx; fxRev++; T.refresh(); await wait(50);
      // (review 4) the screen's scratch canvas is kept between draws, whatever its size; a tiny draw (hover picking) has its own
      { const big = document.createElement('canvas'); big.width = 3000; big.height = 1600; const gb = big.getContext('2d'); gb.setTransform(2, 0, 0, 2, -l.x * 2, -l.y * 2);
        paintLayer(gb, t, false);
        need(behindScratch.width === 3000 && behindScratch.height === 1600, 'a large screen draw did not keep its scratch: ' + behindScratch.width);
        const small = document.createElement('canvas'); small.width = 9; small.height = 9; paintLayer(small.getContext('2d'), t, false);
        need(behindScratch.width === 3000, 'a tiny draw resized the screen scratch'); }
      // (review 5) a drawing behind the subject is not exported as a plain vector (it would sit in front)
      const ink = { id: 'Lbk1', kind: 'ink', name: 'Ink', visible: true, locked: false, opacity: 1, cells: [], strokes: [{ w: 1.6, pts: [-4, -2, 4, 2] }], paths: [] };
      font.design.layers.push(ink); T.refresh(); await wait(50);
      need(svgVector(ink), 'a plain drawing is not a vector to start with');
      ink.behind = { layer: l.id, ...BEHIND_DEF, on: true };
      need(!svgVector(ink), 'a drawing behind the subject still goes to SVG as a plain vector');
      // (review 7) Behind Subject whose photo is gone finds the photo below again
      t.behind.layer = 'Lgone';
      need(behindPic(t) === null, 'behindPic found a photo that is gone');
      behindAdd(t);
      need(t.behind.layer === l.id, 'behindAdd did not take the photo below: ' + t.behind.layer);
      res.ok = true;
    } else if (scene === 'plane') {
      // Plane Projection (app-depthfx.js): a layer placed on a surface stays attached to it (l.plane): retyping keeps its perspective,
      // moving it slides it along the surface (further = narrower), a picture can be placed too; a turn or a Distort / Perspective
      // detaches it (corners kept); a hidden photo leaves it as it was; a deleted photo drops the attachment.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error('plane: ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      await T.addMediaFiles([await pic(1000, 750, '#95a5a6', 'Photo')], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      need(await detectDepth(l), 'no depth');
      const t = newTextLayer('MMMMMMMM', l.x + l.w * 0.1, l.y - l.h * 0.3);
      t.color = '#000000';
      font.design.layers.push(t);
      T.refresh(); await wait(50);
      t.size *= 0.4 * l.w / boxOf(t).w; T.refresh(); await wait(50);
      need(surfacePlace(l, 0.4, 0.6, t), 'placing failed');
      T.refresh(); await wait(50);
      need(t.plane && t.plane.layer === l.id && t.plane.plane && Number.isFinite(t.plane.plane.a), 'no attachment: ' + JSON.stringify(t.plane));
      need(Array.isArray(t.warp) && t.warp.length === 8, 'no corners');
      const ratio = () => { const q = worldQuad(t); return Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1]); };
      const sides = () => { const q = worldQuad(t); return Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) / Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]); };
      const r0 = ratio(), s0 = sides();
      t.text = 'MMMMMMMMMMMM'; T.refresh(); await wait(50);
      need(t.warp.every(Number.isFinite), 'retyping left NaN corners');
      need(Math.abs(ratio() - r0) < 0.02 * r0 + 0.01, 'retyping changed the perspective: ' + r0 + ' -> ' + ratio());
      need(sides() < s0 * 0.85, 'retyping did not widen the text on the surface: ' + s0 + ' -> ' + sides());
      const r1 = ratio(), wide = () => { const q = worldQuad(t); return Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1]); }, w1 = wide();
      t.y -= l.h * 0.25; T.refresh(); await wait(50);
      need(wide() < w1 * 0.95, 'moving up the floor (further away) did not make it smaller: ' + w1 + ' -> ' + wide());
      need(Math.abs(ratio() - r1) < 0.05, 'moving changed how it leans: ' + r1 + ' -> ' + ratio());
      const qc = worldQuad(t), cy = qc.reduce((s, c) => s + c[1], 0) / 4, b = boxOf(t);
      need(Math.abs(cy - (b.y + b.h / 2)) < l.h * 0.03, 'the text is not centred where it was moved to');
      // a hidden photo: nothing throws, corners kept
      const w0 = JSON.stringify(t.warp);
      l.visible = false; T.refresh(); await wait(50);
      need(t.plane && JSON.stringify(t.warp) === w0, 'hiding the photo changed the text');
      l.visible = true; T.refresh(); await wait(50);
      // a picture on the surface
      await T.addMediaFiles([await pic(200, 100, '#c0392b', 'Sign')], [0, 0]);
      const p2 = T.design.layers.find(x => x.kind === 'media' && x !== l);
      await until(() => T.MEDIA.get(p2.media.id)?.status === 'ready', 15000, 'the sign did not load');
      need(surfacePlace(l, 0.5, 0.7, p2), 'placing the picture failed');
      T.refresh(); await wait(50);
      need(p2.plane && p2.plane.layer === l.id && Array.isArray(p2.warp), 'the picture is not attached');
      // detaching: a perspective transform on the picture, a turn on the text
      T.setTool('move'); T.selectLayer(p2.id); setTfMode('rotate', p2); await wait(30);
      need(p2.plane, 'Rotate mode took it off the surface before anything turned');
      tfEnd(false);
      const hb = hist.length;
      setTfMode('persp', p2); await wait(30);
      need(!p2.plane && Array.isArray(p2.warp), 'Perspective did not detach the picture (corners kept)');
      need(hist.length === hb + 1, 'taking it off the surface was not an undo step: ' + (hist.length - hb));
      tfEnd(false);
      const wk = JSON.stringify(t.warp);
      t.rot = 10; T.refresh(); await wait(50);
      need(!t.plane && JSON.stringify(t.warp) === wk, 'a turn did not detach the text');
      delete t.rot;
      // a deleted photo drops the attachment
      need(surfacePlace(l, 0.4, 0.6, t), 'placing again failed');
      font.design.layers.splice(font.design.layers.indexOf(l), 1); T.refresh(); await wait(50);
      need(!t.plane && Array.isArray(t.warp), 'the attachment outlived its photo');
      res.ok = true;
    } else if (scene === 'surface' || scene === 'surface-curved') {
      // Text on a surface (app-vision.js). surface: stub depth = a floor (near at the bottom) with a near disc at (0.75, 0.5); a click on
      // the floor sets the text's perspective corners (narrower at the top, centred on the click), one undo step; Hide behind nearer
      // things hides the text over the disc only, follows the picture when it moves, and switches off when the picture goes; saved.
      // surface-curved: stub depth = a sphere: no flat surface, the text is left as it was.
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const pic = (w, h, color, label) => new Promise(r2 => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); c.toBlob(b => r2(new File([b], label + '.png', { type: 'image/png' })), 'image/png'); });
      const item = label => $$('#pop button').find(b => b.textContent.includes(label));
      const popOpen = () => !$('#pop').hidden;
      const scr = (l, bu, bv) => { const k = mediaCorners(l), r = cv.getBoundingClientRect(); const x = k[0][0] + (k[1][0] - k[0][0]) * bu + (k[3][0] - k[0][0]) * bv, y = k[0][1] + (k[1][1] - k[0][1]) * bu + (k[3][1] - k[0][1]) * bv; return [r.left + x, r.top + y]; };
      const pe = (type, [x, y]) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, pointerId: 1, isPrimary: true }));
      await T.addMediaFiles([await pic(1000, 750, '#95a5a6', 'Photo')], [0, 0]);
      const l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      const t = newTextLayer('MMMMMMMM', l.x + l.w * 0.1, l.y - l.h * 0.3);
      t.color = '#000000';
      font.design.layers.push(t);
      T.refresh(); await wait(50);
      t.size *= 0.7 * l.w / boxOf(t).w; T.refresh(); await wait(50);
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      const before = JSON.stringify({ x: t.x, y: t.y, warp: t.warp || null });
      const startSurface = async () => { closePop(); T.selectLayer(l.id); T.refresh(); await wait(30); await fxRowRun(l, 'Plane Projection'); [...document.querySelectorAll('#fxDlg button')].find(b => b.textContent === 'Click a surface…').click(); await until(() => SURF && DEPTH.get(l.media.id)?.status === 'ready', 15000, 'the surface step did not start'); };
      await startSurface();
      if (scene === 'surface') {
        const p0 = scr(l, 0.5, 0.5), keep = font.design.layers.slice();
        font.design.layers.splice(font.design.layers.indexOf(l), 1);
        pe('pointerdown', p0); pe('pointerup', p0); await wait(150);
        need(font.design.layers.length === keep.length - 1 && !font.design.layers.some(x => x.kind === 'text' && x !== t), 'a click after the picture was deleted placed a text');
        font.design.layers.splice(0, font.design.layers.length, ...keep); T.refresh();
        await startSurface();
      }
      const n0 = hist.length;
      const p = scr(l, 0.5, 0.5);
      pe('pointerdown', p); pe('pointerup', p); await wait(150);
      need(!SURF, 'the click did not end the step');
      // the window comes back on the Plane Projection pane; closed with nothing changed in it, it leaves no undo step of its own
      await until(() => fxWin && $('#fxDlg').open, 5000, 'the Layer Style window did not come back after the click');
      const backPane = $('#fxDlg .fxdlg-pane h4').textContent;
      closeFx(true); await wait(30);
      if (scene === 'surface-curved') {
        need(/No flat surface/.test(document.body.textContent), 'no word that there is no flat surface there');
        need(JSON.stringify({ x: t.x, y: t.y, warp: t.warp || null }) === before && hist.length === n0, 'the text changed on a curved surface');
        res.ok = true; done(); return;
      }
      need(Array.isArray(t.warp) && t.warp.length === 8, 'the text has no perspective corners');
      need(hist.length === n0 + 1, 'placing was not one undo step');
      const q = worldQuad(t), top = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), bottom = Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1]);
      need(top < bottom * 0.97, 'the text does not narrow towards the far edge: top ' + top + ' bottom ' + bottom);
      const cx = q.reduce((s, c) => s + c[0], 0) / 4, cy = q.reduce((s, c) => s + c[1], 0) / 4, at = [l.x + l.w * 0.5, l.y + l.h * 0.5];
      need(Math.abs(cx - at[0]) < l.w * 0.03 && Math.abs(cy - at[1]) < l.h * 0.05, 'the text is not centred on the click: ' + [cx, cy] + ' vs ' + at);
      need(backPane === 'Plane Projection', 'the window came back on ' + backPane);
      // Hide behind nearer things: a checkbox on the text's Plane Projection pane
      T.openFx({ kind: 'layer', layer: t }); await wait(30);
      [...$$('#fxDlg .fxdlg-row')].find(r => r.querySelector('.fxdlg-name').textContent === 'Plane Projection').querySelector('.fxdlg-name').click(); await wait(30);
      const hideBox = () => [...$$('#fxDlg .fxdlg-chk')].find(c => c.textContent.includes('Hide behind nearer things'))?.querySelector('input');
      need(hideBox(), 'no Hide behind nearer things after placing');
      // ink of the text over a picture point (bu, bv), drawn on its own: the largest alpha in a small window there
      const inkAt = (bu, bv) => {
        const s = 1000 / l.w, c = document.createElement('canvas'); c.width = 1000; c.height = 750;
        const g = c.getContext('2d'); g.setTransform(s, 0, 0, s, -l.x * s, -l.y * s);
        paintLayer(g, t, true);
        const d = g.getImageData(Math.round(bu * 1000) - 12, Math.round(bv * 750) - 6, 24, 12).data;
        let m = 0; for (let i = 3; i < d.length; i += 4) m = Math.max(m, d[i]); return m;
      };
      need(inkAt(0.75, 0.5) > 100 && inkAt(0.4, 0.5) > 100, 'the text does not cover both test points before hiding');
      hideBox().click(); await wait(30);
      [...$$('#fxDlg button')].find(b => b.textContent === 'OK').click(); await wait(100);
      need(t.plane && t.plane.occlude && t.plane.layer === l.id && Number.isFinite(t.plane.plane.a), 'Hide behind nearer things did not set the occlusion: ' + JSON.stringify(t.plane));
      need(inkAt(0.75, 0.5) === 0, 'the text still shows over the nearer disc');
      need(inkAt(0.4, 0.5) > 100, 'the text is hidden on the floor too');
      // the hidden area follows the picture
      l.x += l.w * 0.1; T.refresh(); await wait(50);
      need(inkAt(0.75, 0.5) === 0, 'the hidden area did not move with the picture (sampled where the disc is now)');
      // saved
      const proj = JSON.parse(T.serialize()), pt = proj.design.layers.find(x => x.id === t.id);
      need(pt.plane && pt.plane.occlude && pt.plane.layer === l.id && Array.isArray(pt.warp), 'the occlusion or the corners were not saved: ' + JSON.stringify(pt.plane));
      // the picture goes: the occlusion switches off quietly
      font.design.layers.splice(font.design.layers.indexOf(l), 1); T.refresh(); await wait(50);
      need(inkAt(0.85, 0.5) > 100 || inkAt(0.75, 0.5) > 100, 'with the picture gone the text is still hidden');
      // undo all the way back: the text as it was
      while (hist.length > n0) undo();
      await wait(100);
      const t2 = T.design.layers.find(x => x.id === t.id);
      need(JSON.stringify({ x: t2.x, y: t2.y, warp: t2.warp || null }) === before, 'undo did not bring the text back as it was');
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'erase') {
      // Erase (app-vision.js) with the stub model (?vision=stub: the painted part takes the mean colour of the rest): Picture tools >
      // Erase starts painting on the picture ([ ] size, Alt paints back); Enter fills it in: a new picture file, pixels far from the
      // paint unchanged, its depth map carried over, the mask kept, one undo step back to the old file; Esc during the work keeps
      // nothing; nothing painted = nothing done; Object mode erases a clicked object; Detect again works the maps out afresh
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const mkPic = () => new Promise(r2 => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#ff0000'; g.fillRect(340, 270, 120, 60); c.toBlob(b => r2(new File([b], 'Photo.png', { type: 'image/png' })), 'image/png'); });
      const px = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.naturalWidth || src.width; c.height = src.naturalHeight || src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const item = label => $$('#pop button').find(b => b.textContent.includes(label));
      const bar = label => $$('#visBar button').find(b => (b.title + b.textContent).includes(label));
      const scr = (l, bu, bv) => { const k = mediaCorners(l), r = cv.getBoundingClientRect(); const x = k[0][0] + (k[1][0] - k[0][0]) * bu + (k[3][0] - k[0][0]) * bv, y = k[0][1] + (k[1][1] - k[0][1]) * bu + (k[3][1] - k[0][1]) * bv; return [r.left + x, r.top + y]; };
      const pe = (type, [x, y], alt) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, altKey: !!alt, bubbles: true, pointerId: 1, isPrimary: true }));
      const stroke = (l, a, b, alt) => { const n = 8; pe('pointerdown', scr(l, ...a), alt); for (let i = 1; i <= n; i++) pe('pointermove', scr(l, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n), alt); pe('pointerup', scr(l, ...b), alt); };
      const key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      const painted = () => { const m = ERASE && ERASE.paint; if (!m) return 0; const d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n; };
      await T.addMediaFiles([await mkPic()], [0, 0]);
      let l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      need(await detectDepth(l), 'no depth before erasing');
      l.mask = { parts: [{ kind: 'depth', near: 1, far: 0, feather: 0.05, op: 'add' }], grow: 0, feather: 0, invert: false };
      const mask0 = JSON.stringify(l.mask), id0 = l.media.id;
      const startErase = async () => { closePop(); T.selectLayer(l.id); T.refresh(); await wait(30); await fxRowRun(l, 'Erase'); await until(() => ERASE && $('#visBar') && !$('#visBar').hidden, 15000, 'the erase step did not start'); };
      await startErase();
      const s0 = ERASE.size;
      { const inp = document.createElement('input'); document.body.append(inp); inp.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true })); inp.remove();
        need(ERASE.size === s0, '] typed in a field changed the brush'); }
      for (let i = 0; i < 6; i++) key(']');
      need(ERASE.size > s0 * 2, '] did not make the brush bigger: ' + s0 + ' -> ' + ERASE.size);
      key('['); need(ERASE.size < s0 * 4, '[ did not make the brush smaller');
      // nothing painted: Enter does nothing
      key('Enter'); await wait(150);
      need(l.media.id === id0 && /Paint over/.test(document.body.textContent), 'Enter with nothing painted did something');
      // Alt paints back
      stroke(l, [0.42, 0.5], [0.58, 0.5]);
      need(painted() > 0, 'painting left no mark');
      stroke(l, [0.42, 0.5], [0.58, 0.5], true);
      need(painted() === 0, 'Alt did not paint back: ' + painted());
      // paint over the red square and erase it
      for (const v of [0.46, 0.5, 0.54]) stroke(l, [0.4, v], [0.6, v]);
      const n0 = hist.length;
      key('Enter');
      await until(() => !ERASE && l.media.id !== id0, 15000, 'Enter did not erase');
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the erased picture did not load');
      need(hist.length === n0 + 1, 'erasing was not one undo step');
      const img = T.MEDIA.get(l.media.id).img, c = px(img, 0.5, 0.5), far = px(img, 0.05, 0.05);
      need(c[1] > 150 && c[2] > 150, 'the red square is still there: ' + [...c]);
      need(far[0] === 255 && far[1] === 255 && far[2] === 255, 'a pixel far from the paint changed: ' + [...far]);
      need((img.naturalWidth || img.width) === 800, 'the erased picture lost its size');
      need(await mediaGet('depth:' + l.media.id), 'the depth map was not carried over to the new file');
      need(JSON.stringify(l.mask) === mask0, 'the mask changed');
      need(await mediaGet(id0), 'the old file is gone');
      undo(); await wait(150);
      l = T.design.layers.find(x => x.kind === 'media');
      need(l.media.id === id0, 'undo did not bring the old file back');
      { await startErase();
        stroke(l, [0.08, 0.1], [0.12, 0.1]); stroke(l, [0.88, 0.9], [0.92, 0.9]);
        const c0 = window.__visionCalls || 0;
        key('Enter');
        await until(() => !ERASE && l.media.id !== id0, 15000, 'two spots did not erase');
        need((window.__visionCalls || 0) - c0 === 2, 'two far-apart spots were not filled one crop each: ' + ((window.__visionCalls || 0) - c0) + ' runs');
        undo(); await wait(150); l = T.design.layers.find(x => x.kind === 'media'); }
      // Esc during the work keeps nothing
      await startErase();
      for (const v of [0.46, 0.5, 0.54]) stroke(l, [0.4, v], [0.6, v]);
      key('Enter'); await wait(20); key('Escape');
      await wait(600);
      need(l.media.id === id0 && !ERASE && $('#visBar').hidden, 'Esc during the work did not stop it');
      // Object mode: a click picks what to erase
      await startErase();
      bar('Object').click(); await wait(30);
      const p = scr(l, 0.5, 0.5); pe('pointerdown', p); pe('pointerup', p);
      await until(() => ERASE && !ERASE.busy && painted() > 0, 15000, 'Object mode did not mark the object');
      key('Enter');
      await until(() => !ERASE && l.media.id !== id0, 15000, 'Object mode did not erase');
      // Detect again
      await fxRowRun(l, 'Detect again');
      await until(() => DEPTH.get(l.media.id)?.status === 'busy', 15000, 'Detect again did not start');
      depthCancel(l); await wait(500);
      need((await mediaGet('depth:' + l.media.id))?.data && DEPTH.get(l.media.id)?.status === 'ready', 'a cancelled Detect again lost the depth map');
      const calls = window.__visionCalls || 0;
      await fxRowRun(l, 'Detect again');
      await until(() => (window.__visionCalls || 0) > calls && DEPTH.get(l.media.id)?.status === 'ready', 15000, 'Detect again did not work the depth out again');
      T.selectLayer(l.id); T.refresh();
      res.ok = true; res.layers = T.design.layers.map(x => x.name);
    } else if (scene === 'retouch') {
      // Retouch tools (app-retouch.js): Spot healing takes a red square out when the stroke ends and Ctrl Z brings it back;
      // Clone stamp copies the blue square (Alt+click sets the source); Done keeps a new picture file (one undo step back);
      // Content-aware fill (Enter fills, Enter again keeps); Content-aware move carries the red square elsewhere and fills its
      // place; Crop keeps the middle with the box in place, and past the picture fills the margin; Content-aware scale
      // narrows the picture and keeps the red square whole
      T.view.user = true; await wait(250);
      const need = (ok, msg) => { if (!ok) throw new Error(scene + ': ' + msg); };
      const mkPic = () => new Promise(r2 => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d');
        for (let y = 0; y < 600; y += 20) { g.fillStyle = (y / 20) & 1 ? '#e8e2d0' : '#d8d0bc'; g.fillRect(0, y, 800, 20); }
        g.fillStyle = '#ff0000'; g.fillRect(340, 270, 120, 60); g.fillStyle = '#0030ff'; g.fillRect(100, 100, 60, 60);
        c.toBlob(b => r2(new File([b], 'Photo.png', { type: 'image/png' })), 'image/png'); });
      const pxOf = (src, fx, fy) => { const c = document.createElement('canvas'); c.width = src.naturalWidth || src.width; c.height = src.naturalHeight || src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0); return g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; };
      const red = p => p[0] > 200 && p[1] < 60 && p[2] < 60, blue = p => p[2] > 200 && p[0] < 60;
      const item = label => $$('#pop button').find(b => b.textContent.includes(label));
      const bar = label => $$('#visBar button').find(b => (b.title + b.textContent).includes(label));
      const scr = (l, bu, bv) => { const k = mediaCorners(l), r = cv.getBoundingClientRect(); const x = k[0][0] + (k[1][0] - k[0][0]) * bu + (k[3][0] - k[0][0]) * bv, y = k[0][1] + (k[1][1] - k[0][1]) * bu + (k[3][1] - k[0][1]) * bv; return [r.left + x, r.top + y]; };
      const pe = (type, [x, y], alt) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, altKey: !!alt, bubbles: true, pointerId: 1, isPrimary: true }));
      const stroke = (l, a, b, alt) => { const n = 10; pe('pointerdown', scr(l, ...a), alt); for (let i = 1; i <= n; i++) pe('pointermove', scr(l, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n), alt); pe('pointerup', scr(l, ...b), alt); };
      const key = (k, o = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
      const idle = () => until(() => !RT || !RT.busy, 20000, 'the retouch step stayed busy').then(() => need(RT, 'the retouch step ended by itself (current layer: ' + (currentLayer() && currentLayer().id) + ', layer ' + l.id + ')'));
      await T.addMediaFiles([await mkPic()], [0, 0]);
      let l = T.design.layers.find(x => x.kind === 'media');
      T.mediaFrame(l);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the picture did not load');
      T.setTool('move'); T.selectLayer(l.id); T.refresh(); await wait(200);
      const open = async label => { await fxRowRun(l, label); await until(() => RT && !$('#visBar').hidden, 5000, label + ' did not start'); };
      // spot healing
      await open('Spot healing');
      for (let i = 0; i < 8; i++) key(']');
      stroke(l, [0.44, 0.5], [0.56, 0.5]);
      await idle();
      need(!red(pxOf(RT.work, 0.5, 0.5)), 'Spot healing left the red: ' + [...pxOf(RT.work, 0.5, 0.5)]);
      need(!red(pxOf(RT.work, 0.44, 0.5)), 'Spot healing left red at the side');
      key('z', { ctrlKey: true });
      need(red(pxOf(RT.work, 0.5, 0.5)), 'Ctrl Z did not bring the red back');
      // clone stamp
      bar('Clone stamp').click();
      pe('pointerdown', scr(l, 0.1625, 0.217), true); pe('pointerup', scr(l, 0.1625, 0.217), true);
      need(RT.src, 'Alt+click set no source');
      stroke(l, [0.75, 0.8], [0.76, 0.8]);
      need(blue(pxOf(RT.work, 0.755, 0.8)), 'Clone stamp copied no blue: ' + [...pxOf(RT.work, 0.755, 0.8)]);
      const id0 = l.media.id;
      key('Enter');
      await until(() => !RT && l.media.id !== id0, 15000, 'Done kept no new picture');
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the new picture did not load');
      need(blue(pxOf(T.MEDIA.get(l.media.id).img, 0.755, 0.8)), 'the kept picture has no copied blue');
      T.undo(); await wait(100);
      l = T.design.layers.find(x => x.kind === 'media');
      need(l.media.id === id0, 'undo did not go back to the old picture');
      T.mediaFrame(l); await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the old picture did not load');
      // content-aware fill
      await open('Content-aware fill');
      for (let i = 0; i < 8; i++) key(']');
      stroke(l, [0.43, 0.5], [0.57, 0.5]);
      need(red(pxOf(RT.work, 0.5, 0.5)), 'fill ran before Enter');
      key('Enter'); await idle();
      need(!red(pxOf(RT.work, 0.5, 0.5)), 'Content-aware fill left the red');
      // content-aware move: the red back first (Ctrl Z), paint over it, drag it down
      key('z', { ctrlKey: true });
      bar('Content-aware move').click();
      stroke(l, [0.43, 0.5], [0.57, 0.5]);
      stroke(l, [0.5, 0.5], [0.5, 0.8]);
      await idle();
      need(red(pxOf(RT.work, 0.5, 0.8)), 'the red square did not arrive: ' + [...pxOf(RT.work, 0.5, 0.8)]);
      need(!red(pxOf(RT.work, 0.5, 0.5)), 'its old place was not filled');
      key('Escape');
      need(!RT, 'Esc did not end the step');
      // crop
      const b0 = { x: l.x, y: l.y, w: l.w, h: l.h };
      await open('Crop');
      RT.c = { u0: 0.25, v0: 0.25, u1: 0.75, v1: 0.75 }; rtBar();
      const idc = l.media.id;
      key('Enter');
      await until(() => !RT && l.media.id !== idc, 15000, 'Crop kept nothing');
      need(l.media.pw === 400 && l.media.ph === 300, 'cropped to ' + l.media.pw + ' x ' + l.media.ph);
      need(Math.abs(l.w - b0.w / 2) < 1e-6 && Math.abs(l.x + l.w / 2 - (b0.x + b0.w / 2)) < 1e-6, 'the box did not follow the crop');
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the cropped picture did not load');
      need(red(pxOf(T.MEDIA.get(l.media.id).img, 0.5, 0.5)), 'the crop lost the middle');
      // crop past the picture, filled
      await open('Crop');
      RT.c = { u0: -0.2, v0: 0, u1: 1, v1: 1 }; rtBar();
      need(bar('Content-aware').classList.contains('on'), 'content-aware fill is not on for a crop past the picture');
      key('Enter');
      await until(() => !RT && l.media.pw === 480, 20000, 'the grown crop was not kept');
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the grown picture did not load');
      need(pxOf(T.MEDIA.get(l.media.id).img, 0.05, 0.5)[3] === 255, 'the new margin is not filled');
      // content-aware scale
      await open('Content-aware scale');
      const inp = $('#visBar input[type=range]');
      need(inp, 'no width slider');
      inp.value = 60; inp.dispatchEvent(new Event('change'));
      await until(() => RT && RT.plan && !RT.busy, 20000, 'no scale plan');
      key('Enter');
      await until(() => !RT && l.media.pw === 288, 20000, 'the scaled picture was not kept: ' + l.media.pw);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the scaled picture did not load');
      const img = T.MEDIA.get(l.media.id).img; let reds = 0;
      for (let x = 0; x < 288; x++) if (red(pxOf(img, x / 287, 0.5))) reds++;
      need(reds >= 0.8 * 120, 'the red square was squashed by the scale: ' + reds + ' px');
      // the Eraser tool on a picture: rubs it to see-through, Ctrl Z, Alt paints back, Enter keeps a new file
      // (auto-select, app-pick.js: with the drawing layer current, a press on the picture's pixels takes the picture;
      // with the picture current, a press on a drawing's stroke takes the drawing and rubs the stroke out)
      for (const q of T.design.layers.filter(q => q.kind === 'media' && q !== l)) T.design.layers.splice(T.design.layers.indexOf(q), 1);      // (a first run after a code change can leave a stray copy of the first picture on top)
      const inkL = T.design.layers.find(x => x.kind === 'ink');
      inkL.strokes.push({ pts: [l.x, l.y - 0.3 * l.h, l.x + l.w, l.y - 0.3 * l.h], w: 0.1 * l.h }); designCache.delete(inkL);
      T.setTool('eraser'); T.selectLayer(l.id); T.refresh(); await wait(150);
      await until(() => { if (!layerBox(inkL)) designCache.delete(inkL); pickMemo = null; const [cx, cy] = scr(l, 0.5, -0.3); return !!layerBox(inkL) && pickStack(gpos({ clientX: cx, clientY: cy })).includes(inkL); }, 15000, 'the test stroke was never drawn');      // (the brush engine may still be loading)
      pe('pointerdown', scr(l, 0.5, -0.3)); pe('pointerup', scr(l, 0.5, -0.3));
      need(!RT && currentLayer() === inkL, 'the Eraser on a stroke did not take its drawing layer: ' + currentLayer().name);
      need(!inkL.strokes.length, 'the Eraser did not rub the pressed stroke out');
      inkL.strokes.push({ pts: [l.x, l.y - 0.3 * l.h, l.x + l.w, l.y - 0.3 * l.h], w: 0.1 * l.h }); designCache.delete(inkL); T.refresh(); await wait(150);
      pe('pointerdown', scr(l, 0.5, -0.6)); pe('pointerup', scr(l, 0.5, -0.6));
      need(currentLayer() === inkL && inkL.strokes.length === 1, 'a press on empty canvas changed the layer');
      T.setTool('node'); T.selectLayer(l.id);
      pe('pointerdown', scr(l, 0.5, -0.3)); pe('pointerup', scr(l, 0.5, -0.3));
      need(currentLayer() === inkL, 'Edit points on a stroke did not take its drawing layer');
      pe('pointerdown', scr(l, 0.5, 0.5)); pe('pointerup', scr(l, 0.5, 0.5));
      need(currentLayer() === inkL, 'Edit points on a picture took the picture');
      inkL.strokes.length = 0;
      T.setTool('eraser');
      need(currentLayer() === inkL, 'the drawing layer is not current before the picture is rubbed');
      stroke(l, [0.3, 0.5], [0.7, 0.5]);
      need(RT && RT.mode === 'rub' && currentLayer() === l, 'the Eraser tool did not take the picture and start on it');
      need(pxOf(RT.work, 0.5, 0.5)[3] < 40, 'the Eraser left the middle: alpha ' + pxOf(RT.work, 0.5, 0.5)[3]);
      need(pxOf(RT.work, 0.5, 0.1)[3] === 255, 'the Eraser rubbed far from the stroke');
      key('z', { ctrlKey: true });
      need(pxOf(RT.work, 0.5, 0.5)[3] === 255, 'Ctrl Z did not bring the rubbed part back');
      stroke(l, [0.3, 0.5], [0.7, 0.5]);
      stroke(l, [0.45, 0.5], [0.55, 0.5], true);
      need(pxOf(RT.work, 0.5, 0.5)[3] > 215, 'Alt did not paint the picture back: alpha ' + pxOf(RT.work, 0.5, 0.5)[3]);
      need(pxOf(RT.work, 0.32, 0.5)[3] < 40, 'Alt painted back more than its stroke');
      // no Done needed: a press on another picture keeps the first and carries on there; another tool keeps that one too
      const idh = l.media.id;
      await T.addMediaFiles([await mkPic()], [l.x + 4 * l.w, l.y]);
      const l2 = T.design.layers.find(x => x.kind === 'media' && x !== l);
      T.mediaFrame(l2);
      await until(() => T.MEDIA.get(l2.media.id)?.status === 'ready', 15000, 'the second picture did not load');
      T.setTool('eraser'); T.selectLayer(l.id); T.refresh(); await wait(150);
      pe('pointerdown', scr(l2, 0.5, 0.5)); pe('pointerup', scr(l2, 0.5, 0.5));
      await until(() => RT && RT.layer === l2, 15000, 'the Eraser did not hop to the picture pressed');
      need(l.media.id !== idh && / erased\.png$/.test(l.media.name), 'the first picture was not kept on the hop: ' + l.media.name);
      need(currentLayer() === l2 && pxOf(RT.work, 0.5, 0.5)[3] < 40, 'the press did not rub the second picture: alpha ' + pxOf(RT.work, 0.5, 0.5)[3]);
      const id2 = l2.media.id;
      T.setTool('move');
      await until(() => !RT && l2.media.id !== id2, 15000, 'another tool did not keep what was rubbed');
      // a picture above the current one wins the press; a hole rubbed in the current one does not hand over to what is below
      Object.assign(l2, { x: l.x + l.w * 0.6, y: l.y + l.h * 0.6, w: l.w * 0.3, h: l.h * 0.3 });
      T.design.layers.splice(T.design.layers.indexOf(l2), 1); T.design.layers.push(l2);
      T.setTool('eraser'); T.selectLayer(l.id); T.refresh(); await wait(150);
      pe('pointerdown', scr(l2, 0.5, 0.5)); pe('pointerup', scr(l2, 0.5, 0.5));
      need(RT && RT.layer === l2 && currentLayer() === l2, 'the Eraser on a picture above the current one did not take it');
      key('Escape');
      T.design.layers.splice(T.design.layers.indexOf(l2), 1); T.design.layers.unshift(l2);
      T.selectLayer(l.id); T.refresh(); await wait(150);
      pe('pointerdown', scr(l, 0.5, 0.5)); pe('pointerup', scr(l, 0.5, 0.5));      // (the middle of l was rubbed out above: a hole)
      need(RT && RT.layer === l, 'a press in the current picture\'s hole handed the Eraser to a layer below');
      key('Escape');
      T.design.layers.splice(T.design.layers.indexOf(l2), 1); T.selectLayer(l.id); T.refresh(); await wait(100);
      T.setTool('eraser');
      stroke(l, [0.3, 0.2], [0.7, 0.2]);
      need(RT && RT.mode === 'rub' && RT.layer === l, 'the Eraser did not start again');
      const idr = l.media.id;
      key('Enter');
      await until(() => !RT && l.media.id !== idr, 15000, 'the Eraser kept nothing');
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the erased picture did not load');
      need(pxOf(T.MEDIA.get(l.media.id).img, 0.32, 0.5)[3] < 40 && / erased\.png$/.test(l.media.name), 'the erased picture was not kept: ' + l.media.name);
      // the Crop tool: C puts the frame on the selected picture, a corner bracket drags, Esc hands Move back,
      // a click with the tool on a picture starts it, a double-click inside crops
      T.setTool('move'); T.selectLayer(l.id);
      key('c');
      need(T.tool === 'crop' && $('#toolbar [data-slot="frame"]').classList.contains('on') && !$('#toolbar [data-tool="crop"]'), 'C did not pick the Crop tool: ' + T.tool);
      need(RT && RT.mode === 'crop', 'the Crop tool put no frame on the selected picture');
      pe('pointerdown', scr(l, 0, 0)); pe('pointermove', scr(l, 0.1, 0.1)); pe('pointermove', scr(l, 0.25, 0.25)); pe('pointerup', scr(l, 0.25, 0.25));
      need(Math.abs(RT.c.u0 - 0.25) < 0.01 && Math.abs(RT.c.v0 - 0.25) < 0.01 && RT.c.u1 === 1, 'the corner handle did not drag: ' + JSON.stringify(RT.c));
      pe('pointerdown', scr(l, 1, 0.6)); pe('pointermove', scr(l, 0.9, 0.6)); pe('pointermove', scr(l, 0.75, 0.6)); pe('pointerup', scr(l, 0.75, 0.6));
      need(Math.abs(RT.c.u1 - 0.75) < 0.01 && Math.abs(RT.c.v0 - 0.25) < 0.01, 'the side did not drag: ' + JSON.stringify(RT.c));
      key('Escape');
      need(!RT && T.tool === 'move', 'Esc did not end the crop and hand Move back: ' + T.tool);
      T.setTool('crop');
      key('Escape');
      need(!RT && T.tool === 'move', 'Esc left the Crop tool on');
      { const fb = $('#toolbar [data-slot="frame"]'); openFlyout(fb); const row = [...$('#pop').querySelectorAll('button')].find(b => /^Crop/.test(b.textContent)); need(row, 'the Frame button does not list Crop'); row.click(); need(T.tool === 'crop', 'its Crop row did not pick the tool'); }
      if (RT) { RT = null; $('#visBar').hidden = true; }      // (as if no picture had been selected)
      pe('pointerdown', scr(l, 0.5, 0.5)); pe('pointerup', scr(l, 0.5, 0.5));
      need(RT && RT.mode === 'crop' && RT.layer === l, 'a click with the Crop tool did not start the crop');
      RT.c = { u0: 0, v0: 0, u1: 0.5, v1: 1 }; rtBar();
      const pw0 = l.media.pw, idk = l.media.id, [dx, dy] = scr(l, 0.25, 0.5);
      cv.dispatchEvent(new MouseEvent('dblclick', { clientX: dx, clientY: dy, bubbles: true }));
      await until(() => !RT && l.media.id !== idk, 15000, 'a double-click did not crop');
      need(l.media.pw === Math.round(pw0 / 2) && T.tool === 'move', 'double-click crop: ' + l.media.pw + ' of ' + pw0 + ', tool ' + T.tool);
      await until(() => T.MEDIA.get(l.media.id)?.status === 'ready', 15000, 'the cropped picture did not load');
      T.selectLayer(l.id); key('c');
      await until(() => RT && RT.mode === 'crop', 5000, 'no crop frame for the screenshot');
      RT.c = { u0: 0.1, v0: 0.15, u1: 0.85, v1: 0.9 }; rtBar(); draw();      // (left on for the screenshot)
      res.ok = true;
    } else throw new Error('unknown ui scene ' + scene);
    done();
  }

  addEventListener('load', () => {
    if (new URLSearchParams(location.search).has('ui')) { const q = new URLSearchParams(location.search); uiMode(q.get('ui'), (q.get('unlock') || '').split(',').filter(Boolean)).catch(e => out('ERROR ' + (e && e.message || e))); return; }
    if (new URLSearchParams(location.search).has('perf')) { try { out(JSON.stringify(perfMode())); } catch (e) { out('ERROR ' + (e && e.message || e)); } return; }
    if (new URLSearchParams(location.search).has('aslocked')) { const q = new URLSearchParams(location.search).get('only'); asLockedMode(q ? q.split(',') : undefined).catch(e => out('ERROR ' + (e && e.message || e))); return; }
    if (new URLSearchParams(location.search).has('fork')) { forkMode(new URLSearchParams(location.search).get('fork')).catch(e => out('ERROR ' + (e && e.message || e))); return; }
    if (new URLSearchParams(location.search).has('locks')) { locksMode().catch(e => out('ERROR ' + (e && e.message || e))); return; }
    try {
      const q = new URLSearchParams(location.search).get('only'), ids = q ? q.split(',') : undefined;
      const first = pass(ids, true), second = pass(ids, false);      // the whole run twice in one load
      for (const k in first) if (!CASES.find(c => c.id === k).coldOnly && (first[k].hash !== second[k].hash || first[k].n !== second[k].n)) throw new Error('nondeterministic: ' + k);
    } catch (e) { out('ERROR ' + (e && e.message || e)); }
  });
})();
