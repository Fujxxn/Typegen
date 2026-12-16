#!/usr/bin/env node
/* Ribcage on the graphics card (rib-gpu.js) against Ribcage on the CPU: the same strokes drawn both ways, timed on a
   real clock and compared pixel by pixel. Run from PowerShell (Edge exits at once when started from Git Bash):
     node _test/rigs/ribgpu.js                 the hold-B Ribcage picture, four regression letters, a typical stroke
     node _test/rigs/ribgpu.js --runs 5        how many times the typical stroke is timed (default 4, a new seed each)
     node _test/rigs/ribgpu.js --profile       also the functions that took the most time, each way (--lines: the lines
                                               too; --stroke-only: time and profile the typical stroke alone)
     node _test/rigs/ribgpu.js --aslocked      draw with the user's REAL lock table (engines/locks.json, forks applied):
                                               shows whether the locked Ribcage goes through the card. Read-only.
     node _test/rigs/ribgpu.js --software      Edge with --disable-gpu: the shader on the software renderer (a check of
                                               the shader's ink where there is no card; its timings mean nothing)
     node _test/rigs/ribgpu.js --auto          no ?ribgpu=on: the page chooses by itself, as the app does
   Headless Edge is started WITH the graphics card here (the other test tools pass --disable-gpu). Two loads of
   index.html in fresh profiles: ?ribgpu=off, then ?ribgpu=on. The watcher's endpoint (127.0.0.1:47321) is blocked in
   both, so a test page never writes the lock table in engines/.
   Writes passes/ribcage-gpu/<case>-cpu.png, -gpu.png and -compare.png (CPU | card | difference: grey = ink in both,
   red = CPU only, blue = card only). */
'use strict';
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const ROOT = path.resolve(opt('root') || path.join(__dirname, '..', '..'));
const OUT = path.join(ROOT, 'passes', 'ribcage-gpu');
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const RUNS = Math.max(1, +(opt('runs') || 4)), PROFILE = args.includes('--profile'), ASLOCKED = args.includes('--aslocked'), SOFT = args.includes('--software'), AUTO = args.includes('--auto'), LINES = args.includes('--lines'), ONLY = args.includes('--stroke-only');
const IDS = ONLY ? [] : ['rib-claws', 'rib-mixed', 'rib-default-nosty', 'brush-ribcage'];
const CASES = require(path.join(ROOT, '_test', 'regress', 'cases.js')).filter(c => IDS.includes(c.id));

// Runs in the page. o: { cases, runs, aslocked }
const SCENE = async o => {
  const T = window.typegen, G = window.TGRibGpu, out = { cases: {}, stroke: [], quick: [] };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try { Locks.setDisk(null); } catch (e) { /* older page */ }
  // the app's own idle work (it would draw the Ribcage picture first) is held off, as it is while the user moves the mouse
  const hold = setInterval(() => window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 600, clientY: 400 })), 80);
  const t0 = performance.now();
  if (G && G.mode() !== 'off') { G.warm(); while (['new', 'compiling'].includes(G.info().state) && performance.now() - t0 < 40000) await sleep(20); }
  out.compileWait = +(performance.now() - t0).toFixed(0);
  if (o.aslocked) {
    const read = rel => { const x = new XMLHttpRequest(); x.open('GET', rel, false); x.send(); return x.responseText; };
    let applied = {};
    try { applied = JSON.parse(read('engines/forks-applied.json')); } catch (e) { applied = {}; }
    T.font.brushes = T.BR.defaultBrushes();
    T.font.forksApplied = Locks.cleanApplied(applied);
    T.font.locks = Locks.cleanLocks(JSON.parse(read('engines/locks.json')), T.font.forksApplied);
    T.font.unlocked = Locks.cleanUnlocked(Locks.allKeys(T.font.brushes).filter(k => !T.font.locks[k]));
    Locks.warnings.clear();
    await Locks.preload(T.font);
    out.locks = {};
    for (const k in T.font.locks) if (/^ribcage/.test(k)) out.locks[k] = T.font.locks[k].engine;
    out.lockWarnings = [...Locks.warnings];
  }
  T.font.metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
  if (G) G.timing = true;                                      // (gl.finish after the draw, so shader and read-back are timed apart)
  const timed = fn => { if (G) G.tally(true); const a = performance.now(), r = fn(), ms = +(performance.now() - a).toFixed(1); return { r, ms, card: G ? G.tally(false) : null }; };
  const flat = c => { const d = document.createElement('canvas'); d.width = c.width; d.height = c.height; const g = d.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, d.width, d.height); g.drawImage(c, 0, 0); return d.toDataURL('image/png'); };
  const before = G ? G.info() : { gpu: 0, cpu: 0 };
  // 1. the hold-B picture of Ribcage (the app's own job, on a larger canvas)
  if (!o.only) {
    const e = brushEntries().find(x => x.key === 'brush:ribcage'), c = document.createElement('canvas');
    c.width = 1200; c.height = 672;
    try { const k = thumbKey(e); if (k) delete pvStore[k]; } catch (x) { /* not kept */ }
    const m = timed(() => brushThumb(c, e));
    out.cases.picture = { ms: m.ms, card: m.card, url: flat(c) };
  }
  // 2. regression letters
  const draw = (strokes, quick) => {
    T.font.brushes = T.BR.defaultBrushes();
    const g = { adv: 8, cells: new Set(), strokes: JSON.parse(JSON.stringify(strokes)), paths: [] };
    return timed(() => T.buildContours(g, { quick: !!quick }));
  };
  const paint = contours => {
    const S = 70, c = document.createElement('canvas'); c.width = 14 * S; c.height = 16 * S;
    const g = c.getContext('2d'); g.setTransform(S, 0, 0, S, 3 * S, 13 * S); g.fillStyle = '#111'; g.fill(new Path2D(toD(contours)), 'nonzero');
    return flat(c);
  };
  for (const c of o.cases) { const m = draw(c.strokes); out.cases[c.id] = { ms: m.ms, card: m.card, n: m.r.length, url: paint(m.r) }; }
  // 3. a typical stroke: one S, a body width of 1, the Claw style; a new seed each run, so nothing is remembered
  const curve = P => { const q = []; for (let i = 0; i <= 26; i++) { const t = i / 26, u = 1 - t; q.push(+(u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0]).toFixed(3), +(u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1]).toFixed(3)); } return q; };
  const S1 = curve([[1.5, -1], [8, -3], [0, -7], [6.5, -9]]);
  for (let i = 0; i < o.runs; i++) {
    const m = draw([{ w: 1, pts: S1, s: 1, seed: 101 + i, brush: 'ribcage', sty: 'claws' }]);
    out.stroke.push({ ms: m.ms, card: m.card });
    if (i === 0) out.cases.stroke = { ms: m.ms, card: m.card, n: m.r.length, url: paint(m.r) };
    const q = draw([{ w: 1, pts: S1, s: 1, seed: 201 + i, brush: 'ribcage', sty: 'claws' }], true);
    out.quick.push({ ms: q.ms, card: q.card });
  }
  clearInterval(hold);
  out.info = G ? G.info() : null;
  out.drawn = G ? { card: out.info.gpu - before.gpu, cpu: out.info.cpu - before.cpu } : null;
  return out;
};
// Runs in the page: each pair as CPU | card | difference, and the share of pixels that differ.
const COMPARE = async pairs => {
  const img = url => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const res = {};
  for (const id in pairs) {
    const a = await img(pairs[id][0]), b = await img(pairs[id][1]), w = a.width, h = a.height;
    const c = document.createElement('canvas'); c.width = w * 3; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(a, 0, 0); g.drawImage(b, w, 0);
    const A = g.getImageData(0, 0, w, h).data, B = g.getImageData(w, 0, w, h).data, D = g.createImageData(w, h), d = D.data;
    let any = 0, far = 0, ink = 0, flip = 0;
    for (let i = 0; i < w * h; i++) {
      const x = A[i * 4], y = B[i * 4], ia = x < 128, ib = y < 128, df = Math.abs(x - y);
      if (ia || ib) ink++;
      if (df > 0) any++;
      if (df > 32) far++;
      if (ia !== ib) flip++;
      const o = i * 4;
      d[o + 3] = 255;
      if (ia && ib) { d[o] = d[o + 1] = d[o + 2] = 205; } else if (ia) { d[o] = 220; d[o + 1] = 30; d[o + 2] = 30; } else if (ib) { d[o] = 30; d[o + 1] = 70; d[o + 2] = 230; } else { d[o] = d[o + 1] = d[o + 2] = 255; }
    }
    g.putImageData(D, w * 2, 0);
    const pct = v => +(100 * v).toFixed(3);
    res[id] = { w, h, differ: pct(any / (w * h)), clearly: pct(far / (w * h)), flipped: pct(flip / (w * h)), flippedOfInk: pct(flip / Math.max(1, ink)), url: c.toDataURL('image/png') };
  }
  return res;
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
function topSelf(p) {
  const byId = new Map(p.nodes.map(n => [n.id, n])), self = new Map(), dt = p.timeDeltas || [];
  p.samples.forEach((id, i) => { const cf = byId.get(id).callFrame, k = (cf.functionName || '(anon)') + ' ' + (cf.url.split('/').pop().split('?')[0] || '') + ':' + (cf.lineNumber + 1); self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
  let s = [...self.entries()].filter(([k]) => !/\(idle\)|\(program\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ' ' + v.toFixed(0) + 'ms').join(' | ');
  if (LINES) {                                                 // the lines that took the most samples (the engine's own line numbers: a few less than the file's)
    const per = new Map(), unit = p.samples.length ? (p.endTime - p.startTime) / 1000 / p.samples.length : 0;
    for (const n of p.nodes) for (const q of n.positionTicks || []) { const k = (n.callFrame.functionName || '(anon)') + ':' + q.line; per.set(k, (per.get(k) || 0) + q.ticks * unit); }
    s += '\n  lines: ' + [...per.entries()].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => k + ' ' + v.toFixed(0) + 'ms').join(' | ');
  }
  return s;
}
// one load of index.html<query> in a fresh profile; fn(c) runs with the page ready
async function withPage(query, fn) {
  const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgribgpu-'));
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
    const r = await fn(c);
    c.close();
    try { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), bc = await cdp(v.webSocketDebuggerUrl); bc.send('Browser.close'); await new Promise(res => { p.once('exit', res); setTimeout(res, 4000); }); } catch (e) { /* killed below */ }
    return r;
  } finally {
    p.kill();
    await sleep(300);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
}
async function scene(c) {
  if (PROFILE) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start'); }
  const r = await evalIn(c, `(${SCENE})(${JSON.stringify({ cases: CASES, runs: RUNS, aslocked: ASLOCKED, only: ONLY })})`);
  if (PROFILE) r.top = topSelf((await c.send('Profiler.stop')).result.profile);
  return r;
}
const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
const cardLine = k => k && k.total ? ` (card ${k.total}: tables ${k.tables}, upload ${k.upload}, shader ${k.shader}, read-back ${k.readback}; cells ${k.cells})` : '';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tag = (ASLOCKED ? '-aslocked' : '') + (SOFT ? '-software' : '');
  const cpu = await withPage('?ribgpu=off', scene);
  let cmp = null;
  const gpu = await withPage(AUTO ? '' : '?ribgpu=on', async c => {
    const r = await scene(c), pairs = {};
    for (const id in r.cases) if (cpu.cases[id]) pairs[id] = [cpu.cases[id].url, r.cases[id].url];
    cmp = await evalIn(c, `(${COMPARE})(${JSON.stringify(pairs)})`);
    return r;
  });
  console.log('card: ' + JSON.stringify({ mode: gpu.info.mode, state: gpu.info.state, why: gpu.info.why, renderer: gpu.info.renderer, waitedForShader: gpu.compileWait + 'ms' }));
  console.log('strokes drawn in the card page: ' + JSON.stringify(gpu.drawn) + '; in the CPU page: ' + JSON.stringify(cpu.drawn));
  if (ASLOCKED) console.log('locks (ribcage): ' + JSON.stringify(gpu.locks) + (gpu.lockWarnings.length ? '  WARNINGS ' + gpu.lockWarnings.join(', ') : ''));
  console.log('\ncase                 CPU ms   card ms   pixels that differ: any / clearly (>32 of 255) / ink flipped (of all, of ink)');
  for (const id in cmp) {
    const a = cpu.cases[id], b = gpu.cases[id], d = cmp[id];
    save(id + tag + '-cpu.png', a.url); save(id + tag + '-gpu.png', b.url); save(id + tag + '-compare.png', d.url);
    console.log(id.padEnd(20) + String(a.ms).padStart(7) + String(b.ms).padStart(10) + '   ' + d.differ + '% / ' + d.clearly + '% / ' + d.flipped + '% of all, ' + d.flippedOfInk + '% of ink' + cardLine(b.card));
  }
  console.log('\ntypical stroke, fine (each run a new seed):');
  console.log('  CPU  ' + cpu.stroke.map(x => x.ms).join(' / ') + ' ms');
  console.log('  card ' + gpu.stroke.map(x => x.ms).join(' / ') + ' ms');
  gpu.stroke.forEach((x, i) => console.log('    run ' + (i + 1) + cardLine(x.card)));
  console.log('typical stroke, quick (while drawing):');
  console.log('  CPU  ' + cpu.quick.map(x => x.ms).join(' / ') + ' ms');
  console.log('  card ' + gpu.quick.map(x => x.ms).join(' / ') + ' ms' + cardLine(gpu.quick[gpu.quick.length - 1].card));
  if (PROFILE) { console.log('\nCPU page, most self time:  ' + cpu.top); console.log('card page, most self time: ' + gpu.top); }
  console.log('\npictures: ' + OUT);
})().catch(e => { console.error(e.message); process.exit(1); });
