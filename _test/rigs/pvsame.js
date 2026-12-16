#!/usr/bin/env node
/* Picture jobs in the worker (app-pvwork.js) against the same jobs on the page: every hold-B brush picture, every
   Switcher preview (each Cyber sigil style and variation, the Blaydz modes) and the Ribcage card's previews are made
   both ways, in the same order from a fresh start, and what they made is compared byte for byte: the stored path text,
   the pixels of each brush picture, the outlines of each Ribcage preview. Run from PowerShell:
     node _test/rigs/pvsame.js                 Ribcage on the CPU both ways (?ribgpu=off): must be identical
     node _test/rigs/pvsame.js --ribgpu on     Ribcage on the card both ways (the page's card, the worker's card)
     node _test/rigs/pvsame.js --software      Edge with --disable-gpu
     node _test/rigs/pvsame.js --aslocked      with the user's REAL lock table (engines/locks.json, forks applied): several
                                               engines, routed in the worker as on the page. Read-only.
     node _test/rigs/pvsame.js --electron      in the desktop program (desktop/, from source, a throwaway profile)
   Two loads of index.html (file:///, fresh profiles): ?pvwork=off, then ?pvwork=on. The watcher's endpoint is blocked.
   Exit 1 when anything differs or the worker did not draw. */
'use strict';
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const ROOT = path.resolve(opt('root') || path.join(__dirname, '..', '..'));
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const RIB = opt('ribgpu') === 'on' ? 'on' : 'off', SOFT = args.includes('--software'), ASLOCKED = args.includes('--aslocked');

// Runs in the page. worker: go through pvOffload (else call the job's function, as the page always did).
const SCENE = async (worker, aslocked) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try { Locks.setDisk(null); } catch (e) { /* older page */ }
  const hold = setInterval(() => window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 600, clientY: 400 })), 80);      // the app's own idle jobs stay held
  for (let i = 0; i < 200 && (!pvLoaded || Locks.pending()); i++) await sleep(50);
  let locked = null;
  if (aslocked) {                                              // the user's real lock table: several engines, the forks
    const read = rel => { const x = new XMLHttpRequest(); x.open('GET', rel, false); x.send(); return x.responseText; };
    let applied = {};
    try { applied = JSON.parse(read('engines/forks-applied.json')); } catch (e) { applied = {}; }
    font.forksApplied = Locks.cleanApplied(applied);
    font.locks = Locks.cleanLocks(JSON.parse(read('engines/locks.json')), font.forksApplied);
    font.unlocked = Locks.cleanUnlocked(Locks.allKeys(font.brushes).filter(k => !font.locks[k]));
    Locks.warnings.clear();
    await Locks.preload(font);
    locked = [...new Set(Object.values(font.locks).map(l => l.engine))];
  }
  if (window.TGRibGpu && TGRibGpu.mode() !== 'off') { TGRibGpu.warm(); for (let i = 0; i < 400 && ['new', 'compiling'].includes(TGRibGpu.info().state); i++) await sleep(25); }
  const out = {}, times = {}, run = async (id, fn, o) => { const t0 = performance.now(); if (worker) await pvOffload(fn, o); else fn(true); times[id] = Math.round(performance.now() - t0); };
  if (worker && window.TGRibGpu && TGRibGpu.mode() !== 'off') {      // the worker's own card: ready before the first Ribcage job
    pvwStart();
    for (let i = 0; i < 400; i++) { const w = await pvwWorkerInfo(); if (!w || !w.rib || !['new', 'compiling'].includes(w.rib.state)) break; await sleep(25); }
  }
  // hold-B pictures
  for (const e of brushEntries()) {
    const c = document.createElement('canvas'); c.width = 300; c.height = 168;
    const s = pvwScratch(c);
    await run('thumb:' + e.key, real => brushThumb(real ? c : s, e), { text: true });
    const k = e.brush && BR.wingNode(e.brush) ? null : thumbKey(e);
    out['thumb:' + e.key] = JSON.stringify(k && pvStore[k] || null) + '|' + (e.brush && BR.wingNode(e.brush) ? '' : c.toDataURL());
  }
  // Switcher previews: every style with every variation, and the Blaydz modes
  for (const b of font.brushes) {
    if (!b.nodes.some(n => n.type === 'flow')) continue;
    const list = [];
    for (const [style] of SIGIL_STYLE_LIST) { list.push([style, '']); for (const v of SIGIL_VARIANTS[style] || []) list.push([style, v[0]]); }
    for (const [id] of BLAYDZ_MODES) list.push(['blade', id]);
    for (const [style, variant] of list) {
      const id = 'sigil:' + b.id + ':' + style + ':' + variant;
      if (id in out) continue;
      await run(id, () => sigilPreviewD(b, style, variant), { text: true });
      out[id] = sigilPreviewD(b, style, variant);
    }
  }
  // the Ribcage card's previews (kept as outlines)
  const rb = font.brushes.find(x => x.id === 'ribcage');
  if (rb) {
    ui.nib = 'brush:ribcage';
    const c = document.createElement('canvas'); c.width = 400; c.height = 224;
    for (const sty of ['claws', 'mixed', 'bands', 'spines']) {
      await run('rib:' + sty, () => ribPreview(pvwScratch(c), sty));
      out['rib:' + sty] = JSON.stringify(ribSamples.get(ui.nib + '|' + sty) || null);
    }
  }
  clearInterval(hold);
  const hash = {}, len = {};
  for (const k in out) { hash[k] = Locks.hash(out[k]); len[k] = out[k].length; }
  return { hash, len, times, locked, warned: [...Locks.warnings], info: pvwInfo(), wk: worker ? await pvwWorkerInfo() : null, rib: window.TGRibGpu ? TGRibGpu.info() : null };
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map();
  ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id && wait.has(j.id)) { wait.get(j.id)(j); wait.delete(j.id); } };
  const send = (method, params) => new Promise(res => { const i = ++id; wait.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  return new Promise(res => { ws.onopen = () => res({ send, close: () => ws.close() }); });
}
async function evalIn(c, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (!r.result) throw new Error('DevTools: ' + JSON.stringify(r.error || r).slice(0, 300));
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
  return r.result.result.value;
}
async function load(query, worker) {
  const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgpvsame-'));
  const flags = ['--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--allow-file-access-from-files', '--window-size=1400,900', '--remote-debugging-port=' + port, '--user-data-dir=' + prof];
  if (SOFT) flags.push('--disable-gpu');
  const p = cp.spawn(EDGE, flags.concat('about:blank'), { stdio: 'ignore' });
  try {
    let t = null;
    for (let i = 0; i < 100 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'); } catch (e) { /* not up yet */ } if (!t) await sleep(150); }
    if (!t) throw new Error('Edge did not come up (run this from PowerShell)');
    const c = await cdp(t.webSocketDebuggerUrl);
    await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
    await c.send('Page.enable');
    await c.send('Page.navigate', { url: 'file:///' + path.join(ROOT, 'index.html').split(path.sep).join('/') + query });
    for (let i = 0; i < 200; i++) { try { if (await evalIn(c, '!!window.typegen && document.readyState === "complete"')) break; } catch (e) { /* navigating */ } await sleep(100); }
    await sleep(300);
    const r = await evalIn(c, `(${SCENE})(${worker}, ${ASLOCKED})`);
    c.close();
    return r;
  } finally {
    p.kill();
    await sleep(300);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
}
// The desktop program (Electron, from source in desktop/) on a throwaway profile. It opens index.html by itself, with no
// address to put switches in, so both passes run in the one window: the worker first, then - with the cards' own
// memories emptied - the page, whose engines have drawn nothing until then. Every http request is sent to a dead proxy,
// so the page cannot reach the watcher's endpoint (file:// is not affected).
async function electron() {
  const here = path.join(ROOT, 'desktop'), exe = path.join(here, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!fs.existsSync(exe)) throw new Error('no ' + exe);
  const port = 9300 + Math.floor(Math.random() * 600), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tgpvsame-el-'));
  const p = cp.spawn(exe, [here, '--profile=' + path.join(tmp, 'profile'), '--no-import', '--no-watcher', '--remote-debugging-port=' + port, '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=<-loopback>'], { stdio: 'ignore' });
  try {
    let t = null;
    for (let i = 0; i < 200 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page' && /index\.html/.test(x.url)); } catch (e) { /* not up yet */ } if (!t) await sleep(150); }
    if (!t) throw new Error('the desktop program did not come up');
    const c = await cdp(t.webSocketDebuggerUrl);
    for (let i = 0; i < 200; i++) { try { if (await evalIn(c, '!!window.typegen && document.readyState === "complete"')) break; } catch (e) { /* loading */ } await sleep(100); }
    await evalIn(c, 'window.dispatchEvent(new PointerEvent("pointermove", { bubbles: true })); Locks.setDisk(null); location.protocol');
    const b = await evalIn(c, `(${SCENE})(true, ${ASLOCKED})`);
    await evalIn(c, 'sigilSamples.clear(); ribSamples.clear(); pvStore = {}; pvwState = "off"; 1');
    const a = await evalIn(c, `(${SCENE})(false, false)`);
    b.where = await evalIn(c, 'location.protocol + " " + navigator.userAgent.replace(/.*(Electron\\/[\\d.]+).*/, "$1")');
    c.close();
    return [a, b];
  } finally {
    p.kill();
    await sleep(500);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* still held */ }
  }
}
(async () => {
  const [a, b] = args.includes('--electron') ? await electron() : [await load('?pvwork=off&ribgpu=' + RIB, false), await load('?pvwork=on&ribgpu=' + RIB, true)];
  if (b.where) console.log('desktop program: ' + b.where);
  const ids = Object.keys(a.hash);
  let bad = 0;
  for (const id of new Set(ids.concat(Object.keys(b.hash)))) {
    if (a.hash[id] !== b.hash[id]) { bad++; console.log('DIFFERS  ' + id + '  page ' + a.len[id] + ' bytes, worker ' + b.len[id] + ' bytes'); }
  }
  const slow = ids.filter(id => a.times[id] >= 25).map(id => id + ' ' + a.times[id] + ' -> ' + b.times[id] + ' ms').join(', ');
  console.log('jobs: ' + ids.length + '; drawn by the worker ' + b.info.worker + ', on the page ' + b.info.page + ', dropped ' + b.info.stale + ', failed ' + b.info.failed + (b.info.why ? ' (' + b.info.why + ')' : '') + '; worker state ' + b.info.state);
  console.log('Ribcage field: page ' + JSON.stringify(a.rib && { mode: a.rib.mode, state: a.rib.state, gpu: a.rib.gpu, cpu: a.rib.cpu }) + ', worker ' + JSON.stringify(b.wk && b.wk.rib && { mode: b.wk.rib.mode, state: b.wk.rib.state, gpu: b.wk.rib.gpu, cpu: b.wk.rib.cpu }) + '; engines built in the worker: ' + (b.wk ? b.wk.builds : '-'));
  if (ASLOCKED) console.log('lock table engines: ' + (b.locked || []).join(', ') + (b.warned.length ? '  WARNINGS ' + b.warned.join(', ') : ''));
  console.log('jobs of 25 ms or more (page alone -> with the worker, start to picture): ' + slow);
  if (bad || !b.info.worker) { console.log(bad ? 'FAILED: ' + bad + ' of ' + ids.length + ' differ' : 'FAILED: the worker drew nothing'); process.exit(1); }
  console.log('OK ' + ids.length + ' jobs identical');
})().catch(e => { console.error(e.message); process.exit(1); });
