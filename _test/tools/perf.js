#!/usr/bin/env node
/* Real-clock timings of the running app, measured in headless Edge through the DevTools protocol.
   (Plain --dump-dom runs on virtual time, where performance.now() stands still inside a task, so it cannot time anything.)
     node _test/tools/perf.js                 every scenario
     node _test/tools/perf.js switcher        one scenario: ui (startup + every panel), switcher, nodeopen, jobs (each
                                              background picture job, timed)
     node _test/tools/perf.js ui --profile    also a CPU profile: the functions that took the most time
     node _test/tools/perf.js --root <dir>    measure another copy of the app (e.g. an older commit) the same way
     node _test/tools/perf.js warm            the picture jobs' warm-up from nothing kept, hands off: the longest stretch
                                              the page was held (longest task, widest gap between frames)
     node _test/tools/perf.js warmswitch      the Switcher opened and scrolled while that warm-up runs: how late each
                                              key or wheel step reaches the screen
     node _test/tools/perf.js warm --query ?pvwork=off     the same page opened with switches in its address (here: the
                                              picture worker off, so every job runs on the page as it used to)
     node _test/tools/perf.js warm --gpu      Edge with the graphics card (the default passes --disable-gpu)
   Each scenario runs inside the page and returns { name: ms, ... }. Numbers vary run to run by ~20%: compare
   before / after on the same machine, a few runs each. Needs Edge at the usual path (or EDGE=<path>). */
'use strict';
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const ROOT = path.resolve(opt('root') || path.join(__dirname, '..', '..'));
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PROFILE = args.includes('--profile'), GPU = args.includes('--gpu'), QUERY = opt('query') || '';
// self time per function from a CPU profile (Profiler.stop), largest first
function topSelf(p) {
  const byId = new Map(p.nodes.map(n => [n.id, n])), self = new Map(), dt = p.timeDeltas || [];
  p.samples.forEach((id, i) => { const n = byId.get(id), cf = n.callFrame, k = (cf.functionName || '(anon)') + ' ' + (cf.url.split('/').pop() || '') + ':' + (cf.lineNumber + 1); self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
  return [...self.entries()].filter(([k]) => !/(idle)|(program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ' ' + v.toFixed(1) + 'ms').join(' | ');
}
const PICK = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--root' && args[i - 1] !== '--query');

// In-page helpers every scenario gets: T (window.typegen), frame() (wait for a painted frame), key()/wheel() events.
const PRELUDE = `
let out0 = {};
const T = window.typegen;
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const idle = ms => new Promise(r => setTimeout(r, ms));
const key = (type, k, extra) => window.dispatchEvent(new KeyboardEvent(type, Object.assign({ key: k, code: k === 'Tab' ? 'Tab' : k, bubbles: true, cancelable: true }, extra || {})));
const wheel = dy => window.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true, clientX: 400, clientY: 300 }));
const ms = (t0) => +(performance.now() - t0).toFixed(1);
// time a synchronous action, and the time until the next painted frame after it
// every action is preceded by a pointer move, as a real click or key press is (the app holds background work while input comes)
const touch = () => window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 600, clientY: 400 }));
async function timed(fn) { touch(); const t0 = performance.now(); fn(); const sync = ms(t0); await frame(); return { sync, paint: ms(t0) }; }
`;
const SCENARIOS = {
  // a huge design: 150 artboards with 20 layers each (3000 layers: plain-pen drawings and text), zoomed in on one board
  // as you would work. Times the first paint, a pan step, a whole-canvas paint (zoomed out), the Layers panel built and
  // built again, and one undo. Compare with --root <older copy> to see what a change bought.
  many: `
    const out = {};
    setMode('design');
    font.design = newDesign(); designCache = new WeakMap();
    const B = 36, boards = font.design.boards = [], ls = font.design.layers = [];
    for (let r = 0; r < 10; r++) for (let c = 0; c < 15; c++) {
      const id = 'B' + r + '_' + c, x = c * (B + 6), y = r * (B + 6);
      boards.push({ id, name: 'Board ' + (boards.length + 1), x, y, w: B, h: B });
      for (let k = 0; k < 20; k++) {
        const fx = x + 2 + (k % 5) * 6.5, fy = y + 3 + Math.floor(k / 5) * 8;
        if (k % 2) { const l = newTextLayer('Line ' + k, fx, fy); l.board = id; ls.push(l); }
        else { const l = newInkLayer('ink ' + k); l.board = id; l.strokes.push({ w: 0.8, pts: [fx, fy, fx + 2, fy + 3, fx + 4, fy + 1, fx + 5, fy + 4] }); ls.push(l); }
      }
    }
    font.design.active = ls[0].id;
    out.layers = ls.length; out.boards = boards.length;
    if (!layout.layers.open) togglePanel('layers', true);
    view.z = Math.min(cw, chh) / (B * 1.1); view.x = cw / 2 - (B / 2) * view.z; view.y = chh / 2 - (B / 2) * view.z;
    await frame();
    let t0 = performance.now(); draw(); out.firstPaint = ms(t0);
    t0 = performance.now(); for (let i = 0; i < 20; i++) { view.x += 3; draw(); } out.panStep = +(ms(t0) / 20).toFixed(2);
    const z0 = view.z, x0 = view.x, y0 = view.y;
    view.z = Math.min(cw / (15 * (B + 6)), chh / (10 * (B + 6))); view.x = 0; view.y = 0;
    t0 = performance.now(); draw(); out.wholeCanvasPaint = ms(t0);
    view.z = z0; view.x = x0 - 300; view.y = y0 - 200; draw();
    { const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; out.viewHash = String(h); }      // (the same picture old and new: nothing in view was skipped)
    view.x = x0; view.y = y0; draw();
    t0 = performance.now(); renderLayers(); out.layersPanelFirst = ms(t0);
    await frame(); await frame();
    t0 = performance.now(); renderLayers(); out.layersPanelAgain = ms(t0);
    checkpoint(); ls[5].opacity = 0.5;
    t0 = performance.now(); undo(); draw(); out.undo = ms(t0);
    await frame();
    t0 = performance.now(); draw(); out.paintAfterUndo = ms(t0);
    out.histChars = hist.reduce((n, s) => n + s.length, 0);
    return out;`,
  // the picture jobs (Switcher previews, hold-B brush pictures) worked out from nothing kept, nobody touching anything:
  // how long the page was held at a stretch while they ran. In the second session they are all kept: nothing to do.
  warm: `
    const out = {}, long = [], t0 = performance.now();
    try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.startTime >= t0) long.push(e.duration); })).observe({ type: 'longtask', buffered: true }); } catch (e) { /* not supported */ }
    let gap = 0, last = performance.now(), on = true;
    const tick = () => { const n = performance.now(); if (n - last > gap) gap = n - last; last = n; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await idle(1500);
    while ((warmOn || warmQ.length) && performance.now() - t0 < 120000) await idle(100);
    out.warmUpTook = ms(t0);
    await idle(1600); on = false;                               // (and what was made is written to the cache: within a second)
    long.sort((a, b) => b - a);
    out.longestTask = Math.round(long[0] || 0); out.longTasks = long.length + ' (' + long.slice(0, 8).map(Math.round).join(', ') + ')'; out.widestFrameGap = Math.round(gap);
    out.pictures = typeof pvwInfo === 'function' ? JSON.stringify(pvwInfo()) : 'page only';
    out.kept = Object.keys(pvStore).length; out.pageMsPerJob = Object.entries(pvCost).map(([k, v]) => k.replace('thumb:brush:', 'b:').replace('sigil:cybersigil:', 's:') + ' ' + v).join(', ');
    return out;`,
  // the same warm-up with a hand on the Switcher: four times over, the hand rests 2.3 s (a slow job starts after 2 s of
  // stillness), then Tab goes down, the wheel turns eight steps 100 ms apart and Tab comes up. Each of those is due at
  // a set time; how long after that time it is on screen is its lateness (a step that waits behind a job is late by it).
  warmswitch: `
    const out = {}, late = [], rounds = [];
    T.ui.nib = 'brush:cybersigil'; T.setTool('brush'); T.refresh();
    let due = performance.now();
    const at = async (wait, fn) => { due += wait; const w = due - performance.now(); await idle(Math.max(0, w)); fn(); await frame(); const l = performance.now() - due; late.push(l); return l; };
    for (let r = 0; r < 4; r++) {
      let worst = await at(2300, () => key('keydown', 'Tab'));
      for (let i = 0; i < 8; i++) worst = Math.max(worst, await at(100, () => wheel(i < 4 ? 100 : -100)));
      worst = Math.max(worst, await at(100, () => key('keyup', 'Tab')));
      rounds.push(Math.round(worst));
      due = performance.now();
    }
    late.sort((a, b) => b - a);
    out.latestStep = Math.round(late[0]); out.worstPerRound = rounds.join(' / '); out.stepsOver50 = late.filter(v => v > 50).length + ' of ' + late.length; out.medianStep = Math.round(late[late.length >> 1]);
    out.pictures = typeof pvwInfo === 'function' ? JSON.stringify(pvwInfo()) : 'page only';
    return out;`,
  nodeopen: `
    out0 = { nib: T.ui.nib, tool: T.tool }; await idle(${'${WAIT}'} + 50);
    const out = out0;
    for (let i = 0; i < 4; i++) { const r = await timed(() => T.togglePanel('brush', true)); out['open' + i] = r.sync + '/' + r.paint; T.togglePanel('brush', false); await frame(); await idle(40); }
    return out;`,
  jobs: `
    const out = {}; await idle(50); const c = document.createElement('canvas'); c.width = 300; c.height = 168;
    for (const e of brushEntries()) { const t0 = performance.now(); try { brushThumb(c, e); } catch (x) {} out['thumb:' + e.key] = ms(t0); }
    const b = font.brushes.find(x => x.id === 'cybersigil');
    for (const [id] of SIGIL_STYLE_LIST) { const t0 = performance.now(); sigilPreviewD(b, id, ''); out['preview:' + id] = ms(t0); }
    return out;`,
  // startup, and the first / second opening of every panel, card and mode (each timed to the next painted frame)
  ui: `
    const out = {};
    const nav = performance.getEntriesByType('navigation')[0];
    out.bootDomReady = +nav.domContentLoadedEventEnd.toFixed(0); out.bootLoaded = +nav.loadEventEnd.toFixed(0);
    const long = [];
    try { new PerformanceObserver(l => l.getEntries().forEach(e => long.push(e))).observe({ type: 'longtask', buffered: true }); } catch (e) { /* not supported */ }
    await idle(${'${WAIT}'} + 50);
    out.longTasksSoFar = long.length + ' (' + long.map(e => Math.round(e.duration)).sort((a, b) => b - a).slice(0, 6).join(', ') + ')';
    const both = async (name, open, close) => {
      const a = await timed(open); await idle(30); if (close) { close(); await frame(); }
      const b = await timed(open); await idle(30); if (close) { close(); await frame(); }
      out[name] = a.paint + ' / ' + b.paint;
    };
    await both('nodeEditor', () => T.togglePanel('brush', true), () => T.togglePanel('brush', false));
    await both('prefs', () => T.openPrefs(), () => document.getElementById('prefsDlg').close());
    await both('brushPicker', () => brushHudOpen(false), () => brushHudClose());
    await both('seedLibrary', () => SeedLib.open(), () => SeedLib.close());
    await both('menuFile', () => T.openMenu('file'), () => T.closeMenu());
    await both('glyphPanel', () => T.togglePanel('glyphs', true), () => T.togglePanel('glyphs', false));
    await both('stylePanel', () => T.togglePanel('style', true), () => T.togglePanel('style', false));
    await both('help', () => toggleHelp(true), () => toggleHelp(false));
    await both('selectGlyph', () => T.selectGlyph(66), () => T.selectGlyph(65));
    await both('toolBrush', () => T.setTool('brush'), () => T.setTool('pen'));
    await both('lettering', () => T.setMode('lettering'), () => T.setMode('font'));
    return out;`,
  // hold Tab with the Cyber sigil brush: first open (cold) and later opens, scroll steps, Shift+Tab
  switcher: `
    const out = {};
    T.ui.nib = 'brush:cybersigil'; T.setTool('brush'); T.refresh();
    await idle(${'${WAIT}'});
    let r = await timed(() => key('keydown', 'Tab')); out.openFirst = r.paint; out.openFirstSync = r.sync;
    const steps = [];
    for (let i = 0; i < 4; i++) steps.push((await timed(() => wheel(100))).paint);
    out.stepFirstPass = Math.max(...steps); out.steps = steps.join(' / ');
    key('keyup', 'Tab'); await frame();
    r = await timed(() => key('keydown', 'Tab')); out.openAgain = r.paint;
    const steps2 = [];
    for (let i = 0; i < 4; i++) steps2.push((await timed(() => wheel(-100))).paint);
    out.stepAgain = Math.max(...steps2); out.steps2 = steps2.join(' / ');
    key('keyup', 'Tab'); await frame();
    r = await timed(() => key('keydown', 'Tab', { shiftKey: true })); out.openVariant = r.paint;
    key('keyup', 'Tab', { shiftKey: true }); await frame();
    await idle(3000);
    try { out.storedPreviews = String(Object.keys(JSON.parse(localStorage.getItem('typegen.previews.v1') || '{}')).length); } catch (e) { out.storedPreviews = 'err'; }
    out.lockPending = String(Locks.pending());
    return out;`,
};

function edge(url, port, keep) {
  const prof = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'tgperf-'));
  const p = cp.spawn(EDGE, ['--headless=new', ...(GPU ? [] : ['--disable-gpu']), '--no-first-run', '--allow-file-access-from-files', '--window-size=1400,900',
    '--remote-debugging-port=' + port, '--user-data-dir=' + prof, url], { stdio: 'ignore' });
  return { p, prof };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function target(port) {
  for (let i = 0; i < 100; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const t = l.find(x => x.type === 'page'); if (t) return t; } catch (e) { /* not up yet */ }
    await sleep(150);
  }
  throw new Error('Edge did not come up');
}
function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map();
  ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id && wait.has(j.id)) { wait.get(j.id)(j); wait.delete(j.id); } };
  const send = (method, params) => new Promise(res => { const i = ++id; wait.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  return new Promise(res => { ws.onopen = () => res({ send, close: () => ws.close() }); });
}
async function evalIn(c, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (!r.result) throw new Error('DevTools: ' + JSON.stringify(r.error || r).slice(0, 300));
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
  return r.result.result.value;
}

async function runScenario(name, waitMs, keep) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const url = 'file:///' + path.join(ROOT, 'index.html').split(path.sep).join('/') + QUERY;
  // Edge starts on a blank page, so the watcher's endpoint can be blocked before the app loads: a test page in a fresh
  // profile locks every brush to the current engine, and must never post that lock table to engines/locks.json
  const { p, prof } = edge('about:blank', port, keep);
  try {
    const t = await target(port), c = await cdp(t.webSocketDebuggerUrl);
    await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
    await c.send('Page.enable'); await c.send('Page.navigate', { url });
    for (let i = 0; i < 200; i++) { try { if (await evalIn(c, '!!window.typegen')) break; } catch (e) { /* still loading */ } await sleep(50); }
    await evalIn(c, `new Promise(r => { const go = () => window.typegen ? setTimeout(r, 300) : setTimeout(go, 50); go(); })`);
    const body = SCENARIOS[name].replace('${WAIT}', String(waitMs));
    if (PROFILE) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start'); }
    const res = await evalIn(c, `(async () => { ${PRELUDE} ${body} })()`);
    if (PROFILE) { const { profile } = (await c.send('Profiler.stop')).result; res.profileTop = topSelf(profile); }
    c.close();
    // close Edge properly, so what the page wrote to localStorage reaches the profile (a kill can lose it)
    try { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), bc = await cdp(v.webSocketDebuggerUrl); bc.send('Browser.close'); await new Promise(r => { p.once('exit', r); setTimeout(r, 5000); }); } catch (e) { /* killed below */ }
    return res;
  } finally {
    p.kill();
    await sleep(300);
    if (!keep) try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
}

(async () => {
  const names = PICK.length ? PICK : Object.keys(SCENARIOS);
  for (const n of names) {
    if (!SCENARIOS[n]) { console.error('no scenario ' + n + ' (have: ' + Object.keys(SCENARIOS).join(', ') + ')'); process.exit(2); }
    // a first session straight after load (nothing warmed), one after 3 s of idle time, and a second session on the
    // first one's browser profile (what the app kept in localStorage is there), straight after load
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgperf-keep-'));
    const runs = [['first session, right after load', 0, prof], ['first session, after 3 s idle', 3000, null], ['second session, right after load', 0, prof]];
    for (const [label, w, keep] of runs) {
      const r = await runScenario(n, w, keep);
      console.log(`${n} (${label}): ` + Object.entries(r).map(([k, v]) => `${k} ${v}${typeof v === 'number' ? 'ms' : ''}`).join(', '));
    }
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
})().catch(e => { console.error(e.message); process.exit(1); });
