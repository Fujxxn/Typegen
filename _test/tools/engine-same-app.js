#!/usr/bin/env node
/* Every regression case drawn in the running app (headless Edge, so with a canvas: Outline and Ribcage ink too) by the
   frozen engines named, in two copies of the app; the outlines' path text compared. For speed work that must change nothing:
     git archive HEAD | tar -x -C <old>; copy engines/*.js there
     node _test/tools/engine-same-app.js <old root> [--engine 8e2fda21ad504452,live] [--only id,id]
   Exits 1 on any difference. */
'use strict';
const path = require('path'), fs = require('fs'), { open, sleep } = require('./live.js');
const ROOT = path.resolve(__dirname, '..', '..'), args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const OLD = path.resolve(args[0]), ONLY = opt('only', ''), ENGINES = opt('engine', '8e2fda21ad504452,live').split(',');
const cases = require(path.join(ROOT, '_test', 'regress', 'cases.js')).filter(c => !ONLY || ONLY.split(',').some(o => c.id.includes(o)));
const data = (fs.readdirSync(path.join(ROOT, 'engines')).find(f => f.endsWith('.data.js')) || '').replace('.data.js', '');
const run = async (root, eng) => {
  const c = await open('about:blank');
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
  await c.send('Page.navigate', { url: 'file:///' + root.split(path.sep).join('/') + '/index.html?regress=1' });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await c.eval('!!window.typegen', 5000)) break; } catch (e) { /* loading */ } }
  await sleep(500);
  if (eng !== 'live') await c.eval(`(async () => { for (const k of Locks.allKeys(font.brushes)) font.locks[k] = { engine: '${eng}', data: '${data}' }; await Locks.preload(font); if (!Locks.engineFor('${eng}', '${data}')) throw new Error('engine not loaded'); })()`);
  const out = {};
  for (const k of cases) out[k.id] = JSON.parse(await c.eval(`(() => { const t = performance.now(), cs = buildContours({ strokes: ${JSON.stringify(k.strokes)}, cells: new Set(), paths: [] }, { quick: false }), ms = performance.now() - t; return JSON.stringify([Locks.hash(toD(cs)), cs.length, Math.round(ms)]); })()`));
  c.close();
  return out;
};
(async () => {
  let bad = 0;
  for (const e of ENGINES) {
    const a = await run(OLD, e), b = await run(ROOT, e);
    for (const id in a) { const same = a[id][0] === b[id][0]; if (!same) bad++; console.log(`${same ? 'same' : 'DIFF'} ${e.slice(0, 6)} ${id.padEnd(28)} ${String(a[id][2]).padStart(6)} ms -> ${String(b[id][2]).padStart(6)} ms${same ? '' : `  ${a[id][1]} -> ${b[id][1]} outlines`}`); }
  }
  console.log(bad ? bad + ' DIFFERENT' : 'all the same');
  setTimeout(() => process.exit(bad ? 1 : 0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
