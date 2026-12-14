// Tatreez Stitched look on the editor canvas: node _test/rigs/tatreez-stitched-canvas.js  (PowerShell; real clock, headless Edge)
// Opens the app (?regress=1, file://) with a real piece: a two-thread Rose fill framed by an Old man's teeth border above
// and below, Stitched on linen (cream) and on black aida; sets the view to 12, 32 and 96 px a cell, paints the canvas the way
// the app does (draw(): the chunks of tzStitchPaint, waiting for the ones built after the paint) and saves the editor
// canvas to passes/tatreez/stitched/canvas-<cloth>-<px>.png, with the paint times (first paint, complete, warm).
'use strict';
const path = require('path'), fs = require('fs'), L = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'passes', 'tatreez', 'stitched');
const PAGE = String.raw`
window.__tz = {};
__tz.setup = async function (cloth, clothColor) {
  const T = window.typegen, w = 4, M = id => TZ_MOTIFS.find(m => m.id === id);
  const rose = M('tz-rose'), teeth = M('tz-old-mans-teeth'), N = 42, bh = teeth.h;
  const box = (i0, j0, i1, j1) => [[i0 * w + 0.5, j0 * w + 0.5], [i1 * w - 0.5, j0 * w + 0.5], [i1 * w - 0.5, j1 * w - 0.5], [i0 * w + 0.5, j1 * w - 0.5], [i0 * w + 0.5, j0 * w + 0.5]].flat();
  const st = (id, pts, m, thread) => ({ id, w, s: 1, brush: 'tatreez', seed: 1, pts, tz: { op: 'fill', m, motif: m.id, thread } });
  const layer = { id: 'Lt', kind: 'ink', name: 'Tatreez', visible: true, locked: false, opacity: 1, cells: [], paths: [],
    tzThreads: [{ color: '#a3201d' }, { color: '#2f6b3a' }, { color: '#283a78' }],
    tzLook: { look: 'stitched', cloth, clothColor, margin: 4 },
    strokes: [st('a', box(0, 0, N, N), rose, [0, 1]), st('b', box(0, -bh - 1, N, -1), teeth, [2]), st('c', box(0, N + 1, N, N + bh + 1), teeth, [2])] };
  const proj = { app: 'typegen', version: 1, name: 'stitched-canvas', brushes: T.font.brushes, brushVersion: 53, wildBrush: 1, tatreezBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Lt', bg: '#ffffff', layers: [layer] } };
  await T.openProject(JSON.stringify(proj));
  await new Promise(r => setTimeout(r, 200));
  return { cells: tzPiece(T.font.design.layers[0]).cells.size, mid: [N * w / 2, N * w / 2] };
}
__tz.view = async function (cellPx, mid) {
  const T = window.typegen, w = 4, dpr = window.devicePixelRatio || 1, z = cellPx / w / dpr;
  T.view.z = z; T.view.user = true; T.view.x = cw / 2 - mid[0] * z; T.view.y = chh / 2 - mid[1] * z;
  let t0 = performance.now(); draw(); const first = performance.now() - t0;
  t0 = performance.now();
  while (TZ_LATER.on || TZ_LATER.jobs.length) await new Promise(r => setTimeout(r, 20));
  draw(); const done = performance.now() - t0 + first;
  t0 = performance.now(); draw(); const warm = performance.now() - t0;
  return { first: Math.round(first), complete: Math.round(done), warm: +warm.toFixed(1), png: cv.toDataURL('image/png') };
}
`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress=1';
  const c = await L.open(url, { size: '1400,900' });
  try {
    for (let i = 0; i < 100; i++) { await L.sleep(200); if (await c.eval('!!(window.typegen && typeof tzStitchPaint === "function" && typeof TZ_MOTIFS !== "undefined")').catch(() => false)) break; }
    await c.eval(PAGE + ";1");
    for (const [cloth, col, tag] of [['linen', '#efe6d2', 'linen'], ['aida', '#141414', 'black-aida']]) {
      const s = await c.eval(`window.__tz.setup(${JSON.stringify(cloth)}, ${JSON.stringify(col)})`);
      for (const px of [12, 32, 96]) {
        const r = await c.eval(`window.__tz.view(${px}, ${JSON.stringify(s.mid)})`);
        const file = path.join(out, `canvas-${tag}-${px}.png`);
        fs.writeFileSync(file, Buffer.from(r.png.split(',')[1], 'base64'));
        console.log(`${tag} ${px} px a cell (${s.cells} cells): first paint ${r.first} ms, complete ${r.complete} ms, warm ${r.warm} ms -> ${file}`);
      }
    }
  } finally { c.close(); setTimeout(() => process.exit(0), 1200); }
})().catch(e => { console.error(e); process.exit(1); });
