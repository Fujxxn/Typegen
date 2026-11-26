#!/usr/bin/env node
/* The Liquid brush redraws the reference's own centre lines (training-data/liquid/ref-strokes.json, written by
   liquid_measure.py ref) in the app (headless Edge, ?regress), at the reference's pixel size, and saves the picture for
   liquid_measure.py to score, plus a sheet beside the reference.
     node _test/measure/liquid_redraw.js [--engine <id>|live] [--tag name] [--brush '<json of a brush graph>'] [--seed n]
   Out: passes/liquid/<tag>.png (ink on see-through), passes/liquid/<tag>-sheet.png */
'use strict';
const path = require('path'), fs = require('fs'), { open, sleep } = require('../tools/live.js');
const ROOT = path.join(__dirname, '..', '..'), args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const TAG = opt('tag', 'redraw'), ENGINE = opt('engine', ''), BRUSH = opt('brush', ''), SEED = +opt('seed', '1');
const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'training-data', 'liquid', 'ref-strokes.json'), 'utf8'));
(async () => {
  const c = await open('about:blank');
  await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
  await c.send('Page.navigate', { url: 'file:///' + path.resolve(ROOT).split(path.sep).join('/') + '/index.html?regress=1' });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await c.eval('!!window.typegen', 5000)) break; } catch (e) { /* loading */ } }
  await sleep(800);
  const data = (fs.readdirSync(path.join(ROOT, 'engines')).find(f => f.endsWith('.data.js')) || '').replace('.data.js', '');
  if (ENGINE && ENGINE !== 'live') await c.eval(`(async () => { font.locks.liquid = { engine: '${ENGINE}', data: '${data}' }; await Locks.preload(font); if (!Locks.engineFor('${ENGINE}', '${data}')) throw new Error('engine ${ENGINE} not loaded'); })()`);
  else await c.eval('(() => { delete font.locks.liquid; return 1; })()');
  if (BRUSH) await c.eval(`(() => { const b = ${BRUSH}; const i = font.brushes.findIndex(x => x.id === 'liquid'); font.brushes[i] = { ...b, id: 'liquid' }; return 1; })()`);
  const url = await c.eval(`(() => {
    const R = ${JSON.stringify(R)}, K = 10, W = R.size[0], H = R.size[1];      // (10 reference pixels a unit)
    const strokes = R.strokes.map((s, i) => ({ brush: 'liquid', s: 1, w: R.width_px / K, pts: s.pts.map(v => v / K), seed: ${SEED} * 97 + i * 13 }));
    const cs = buildContours({ strokes, cells: new Set(), paths: [] }, { quick: false });
    const g = document.createElement('canvas'); g.width = W; g.height = H; const x = g.getContext('2d');
    x.setTransform(K, 0, 0, K, 0, 0); x.fillStyle = '#000'; x.fill(new Path2D(toD(cs)), 'nonzero');
    return g.toDataURL(); })()`);
  const out = path.join(ROOT, 'passes', 'liquid'); fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, TAG + '.png');
  fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log(file);
  c.close(); setTimeout(() => process.exit(0), 800);
})().catch(e => { console.error(e); process.exit(1); });
