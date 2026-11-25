#!/usr/bin/env node
/* What drawing with a brush costs, on a real clock: real mouse moves (DevTools input, 125 a second) in headless Edge.
     node _test/tools/strokeperf.js [brush ids, comma separated; 'all']   default liquid
       --mode design,font   --zoom 1,4,16 (times 100 %)   --size <px on screen; else 1.2 units>   --n 0,8 (strokes on the layer already)
       --len short,long     --profile (the functions that took the time)   --root <older copy>   --shots <dir>   --engine <id> (every key locked to engines/<id>.js, as an old project's are)
   Prints per case: the paints of the live stroke (median / worst ms), how many paints a second, the finish (let go to the
   next frame), a whole rebuild after it, a repaint. file://, ?regress; the watcher's port is blocked.
   Nothing here checks a result: the look of a stroke at any zoom is the UI scene strokezoom. */
'use strict';
const path = require('path'), fs = require('fs');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const ROOT = path.resolve(opt('root', path.join(__dirname, '..', '..')));
const { open, sleep } = require('./live.js');
const names = args.filter((a, i) => !a.startsWith('--') && !(i && args[i - 1].startsWith('--') && args[i - 1] !== '--profile'))[0] || 'liquid';
const list = (n, d) => opt(n, d).split(',');
const MODES = list('mode', 'design'), ZOOMS = list('zoom', '1').map(Number), NS = list('n', '0').map(Number), LENS = list('len', 'short,long'), SIZE = opt('size', ''), PROF = args.includes('--profile'), SHOTS = opt('shots', '');
function topSelf(p, n = 12) {
  const byId = new Map(p.nodes.map(q => [q.id, q])), self = new Map(), dt = p.timeDeltas || [];
  p.samples.forEach((id, i) => { const q = byId.get(id), cf = q.callFrame, k = (cf.functionName || '(anon)') + ' ' + (cf.url.split('/').pop().split('?')[0] || '') + ':' + (cf.lineNumber + 1); self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
  return [...self.entries()].filter(([k]) => !/\(idle\)|\(program\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => '      ' + v.toFixed(0).padStart(6) + ' ms  ' + k).join('\n');
}
// a hand's line on screen (px): short ~ 300 px in half a second, long ~ 3500 px in 2.4 s
const hand = (len, w, h) => {
  const n = len === 'long' ? 300 : 60, A = [], cx = w / 2, cy = h / 2;
  for (let i = 0; i < n; i++) { const t = i / (n - 1); A.push(len === 'long' ? [cx - 0.3 * w + 0.6 * w * t + 70 * Math.sin(t * 40), cy + 0.28 * h * Math.sin(t * 14) + 20 * Math.sin(t * 31)] : [cx - 120 + 240 * t, cy + 60 * Math.sin(t * 5)]); }
  return A;
};
(async () => {
  const c = await open('about:blank', { size: '1600,1000' });
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
  await c.send('Page.navigate', { url: 'file:///' + ROOT.split(path.sep).join('/') + '/index.html?regress=1' });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await c.eval('!!window.typegen', 5000)) break; } catch (e) { /* loading */ } }
  await sleep(500);
  await c.eval('(() => { window.__p = []; const d0 = draw; draw = function () { const t = performance.now(); const r = d0.apply(this, arguments); __p.push(performance.now() - t); return r; }; return 1; })()');
  // an old project: its brushes are locked to the engine of the day it was started
  const ENG = opt('engine', '');
  if (ENG) await c.eval(`(async () => { const data = ${JSON.stringify((fs.readdirSync(path.join(ROOT, 'engines')).find(f => f.endsWith('.data.js')) || '').replace('.data.js', ''))}; for (const k of Locks.allKeys(font.brushes)) font.locks[k] = { engine: '${ENG}', data }; await Locks.preload(font); if (!Locks.engineFor('${ENG}', data)) throw new Error('engine not loaded'); cache.clear(); designCache = new WeakMap(); })()`);
  const mouse = (type, x, y, buttons) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  const all = JSON.parse(await c.eval('JSON.stringify(font.brushes.map(b => b.id))'));
  const ids = names === 'all' ? all : names.split(',');
  const med = a => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0), r1 = v => v.toFixed(1);
  for (const id of ids) for (const mode of MODES) for (const z of ZOOMS) for (const n of NS) for (const len of LENS) {
    const R = JSON.parse(await c.eval(`(() => {
      if (font.mode !== '${mode}') setMode('${mode}');
      if ('${mode}' === 'design') { font.design = newDesign(); designCache = new WeakMap(); } else { const g = G(); g.strokes = []; g.paths = []; cache.clear(); }
      ui.nib = 'brush:${id}'; setTool('brush'); ui.steady = 0.5;
      view.z = 30 * ${z}; view.user = true; view.x = cw / 2; view.y = chh / 2;
      ui.brushW = ${SIZE ? SIZE + ' / view.z' : '1.2'};
      const g = G(); for (let k = 0; k < ${n}; k++) { const pts = []; for (let i = 0; i < 40; i++) { const t = i / 39; pts.push((-420 + 840 * t) / view.z, (-250 + k * 60 + 24 * Math.sin(t * 9 + k)) / view.z); } g.strokes.push({ w: ui.brushW, pts, brush: '${id}', s: 1, seed: 5 + k }); }
      ${mode === 'design' ? 'designChanged(false)' : 'glyphChanged()'};
      const r = cv.getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.width, r.height]); })()`));
    await sleep(400);
    if (PROF) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 250 }); await c.send('Profiler.start'); }
    const P = hand(len, R[2], R[3]).map(([x, y]) => [R[0] + x, R[1] + y]);
    await c.eval('__p.length = 0; 1');
    await mouse('mouseMoved', P[0][0], P[0][1], 0); await mouse('mousePressed', P[0][0], P[0][1], 1);
    const t0 = Date.now(), waits = [];
    for (let i = 1; i < P.length; i++) { waits.push(mouse('mouseMoved', P[i][0], P[i][1], 1)); const w = t0 + i * 8 - Date.now(); if (w > 0) await sleep(w); }
    await Promise.all(waits);
    const secs = (Date.now() - t0) / 1000;
    const live = JSON.parse(await c.eval('JSON.stringify(__p)'));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await c.shot(path.join(SHOTS, `${id}-${mode}-${z}x-${len}-live.png`)); }
    await c.eval('__p.length = 0; 1');
    const f0 = Date.now(); await mouse('mouseReleased', P[P.length - 1][0], P[P.length - 1][1], 0);
    await c.eval('new Promise(r => requestAnimationFrame(() => setTimeout(() => r(1), 0)))'); const finMs = Date.now() - f0;
    await sleep(250);
    if (SHOTS) await c.shot(path.join(SHOTS, `${id}-${mode}-${z}x-${len}-done.png`));
    let prof = '';
    if (PROF) prof = '\n' + topSelf((await c.send('Profiler.stop')).result.profile);
    const E = JSON.parse(await c.eval(`(() => { const t = () => performance.now(); let a = t(); ${mode === 'design' ? 'designCache = new WeakMap()' : 'cache.clear()'}; draw(); const re = t() - a; a = t(); draw(); const rp = t() - a; const g = G(), cs = ${mode === 'design' ? 'layerPath(designInk()).cs' : 'gpath(curCp).cs'}; return JSON.stringify({ re, rp, pts: g.strokes.slice(${n}).reduce((s, q) => s + q.pts.length / 2, 0), strokes: g.strokes.length - ${n}, segs: cs.reduce((s, q) => s + q.length, 0) }); })()`));
    console.log(`${id.padEnd(14)} ${mode} ${(z * 100 + '%').padStart(6)} ${String(n).padStart(2)} there ${len.padEnd(5)} live ${r1(med(live)).padStart(6)} / ${r1(Math.max(0, ...live)).padStart(6)} ms, ${String(Math.round(live.length / secs)).padStart(3)} paints/s (${r1(secs)} s)  finish ${r1(finMs)}  rebuild ${r1(E.re)}  repaint ${r1(E.rp)}  | ${E.strokes} stroke, ${E.pts} pts, ${E.segs} segs${prof}`);
  }
  c.close(); setTimeout(() => process.exit(0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
