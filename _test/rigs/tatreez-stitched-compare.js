// Tatreez Stitched look against the reference photos: node _test/rigs/tatreez-stitched-compare.js [tag]  (PowerShell; real clock, headless Edge)
// Serves the worktree on a free localhost port, opens the app (?regress=1) and builds a piece on the editor canvas: a 12 x 12
// block in one thread, single crosses, a diagonal line and a row of half stitches in a second thread on the cloth beside it.
// Painted the way the app paints (draw(): the chunks, waiting for the ones built after the paint) at 96 px a cell (the close-up)
// and 32 px a cell (mid distance), on cream linen (madder and black) and on black aida (blue and green). Crops of the canvas
// are laid beside crops of references/tatreez/ at the same cell size:
//   compare-<tag>-96.png  black-aida fill | aida fill; black-aida cloth edge | aida edge; ramallah-leech fill | linen fill;
//                         ramallah-leech single crosses on linen | linen singles
//   compare-<tag>-32.png  the same at 32 px a cell, 18 cells across
// in passes/tatreez/stitched/ (tag defaults to 'now'), with the paint times.
'use strict';
const path = require('path'), fs = require('fs'), http = require('http'), L = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'passes', 'tatreez', 'stitched');
const tag = process.argv[2] || 'now';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
function serve() {
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u);
    if (!f.startsWith(root)) { r.writeHead(403); return r.end(); }
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); });
  });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res(srv)));
}
const PAGE = String.raw`
window.__tc = {};
const W = 4;
__tc.setup = async function (cloth, clothColor, threads) {
  const T = window.typegen, cells = [];
  for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) if (!(i >= 9 && j < 3)) cells.push([i, j, 0, 'x']);
  for (let k = 0; k < 12; k++) cells.push([13 + k, k, 1, 'x']);                       // a diagonal line of single crosses
  for (let j = 0; j < 12; j += 3) for (let i = 15; i < 25; i += 3) cells.push([i + (j % 2), j + 1, 1, 'x']);   // scattered
  for (let i = 0; i < 12; i++) cells.push([i, 13, 1, '/']);                            // a row of half stitches
  for (let i = 0; i < 12; i++) cells.push([i, 15, 1, 'x']);                            // a single row
  const st = { id: 'a', w: W, s: 1, brush: 'tatreez', seed: 1, pts: [0.5 * W, 0.5 * W], tz: { op: 'text', cells, text: { s: '', family: '', rows: 1 } } };
  const layer = { id: 'Lc', kind: 'ink', name: 'Tatreez', visible: true, locked: false, opacity: 1, cells: [], paths: [],
    tzThreads: threads.map(color => ({ color })), tzLook: { look: 'stitched', cloth, clothColor, margin: 4 }, strokes: [st] };
  const proj = { app: 'typegen', version: 1, name: 'stitched-compare', brushes: T.font.brushes, brushVersion: 53, wildBrush: 1, tatreezBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Lc', bg: '#ffffff', layers: [layer] } };
  await T.openProject(JSON.stringify(proj));
  await new Promise(r => setTimeout(r, 200));
  return tzPiece(T.font.design.layers[0]).cells.size;
};
// the canvas at cellPx a cell, centred on cell (ci, cj); n cells across of it as a canvas
__tc.view = async function (cellPx, ci, cj, n) {
  const T = window.typegen, d = window.devicePixelRatio || 1, z = cellPx / W / d;
  T.view.z = z; T.view.user = true; T.view.x = Math.round(cw / 2 - ci * W * z); T.view.y = Math.round(chh / 2 - cj * W * z);
  let t0 = performance.now(); draw(); const first = performance.now() - t0;
  t0 = performance.now();
  while (TZ_LATER.on || TZ_LATER.jobs.size) await new Promise(r => setTimeout(r, 20));
  draw(); const complete = performance.now() - t0 + first;
  t0 = performance.now(); draw(); const warm = performance.now() - t0;
  const x0 = Math.round(((ci - n / 2) * W * z + T.view.x) * d), y0 = Math.round(((cj - n / 2) * W * z + T.view.y) * d), S = Math.round(n * cellPx);
  const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(cv, x0, y0, S, S, 0, 0, S, S);
  return { c, t: { first: Math.round(first), complete: Math.round(complete), warm: +warm.toFixed(1) } };
};
const img = async f => { const im = new Image(); im.src = '/references/tatreez/' + f; await im.decode(); return im; };
__tc.sheet = async function (px) {
  const n = px === 96 ? 6 : 18, S = n * px;
  // [reference file, sx, sy, source px a cell, cloth, cloth colour, threads, centre cell of the render crop, label]
  const rows = [
    ['black-aida.jpg', 560, 420, 48, 'aida', '#141414', ['#118dce', '#3fae6a'], [6, 6], 'fill'],
    ['black-aida.jpg', 0, 1880, 42, 'aida', '#141414', ['#118dce', '#3fae6a'], px === 96 ? [12.5, 9] : [12, 7], 'cloth and edge'],
    ['ramallah-leech.jpg', 300, 1220, 23.75, 'linen', '#efe6d2', ['#a3201d', '#1c1a1a'], [6, 6], 'fill'],
    ['ramallah-leech.jpg', 100, 380, 24.5, 'linen', '#efe6d2', ['#a3201d', '#1c1a1a'], px === 96 ? [16, 4] : [14, 8], 'single crosses on linen'],
  ];
  const cvs = document.createElement('canvas'); cvs.width = 2 * S + 30; cvs.height = rows.length * (S + 26) + 10;
  const g = cvs.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, cvs.width, cvs.height);
  const times = []; let last = '';
  for (let k = 0; k < rows.length; k++) {
    const [f, sx, sy, cpx, cloth, col, th, [ci, cj], what] = rows[k], y = 10 + k * (S + 26);
    const im = await img(f);
    g.drawImage(im, sx, sy, n * cpx, n * cpx, 10, y, S, S);
    const key = cloth + col; if (key !== last) { await __tc.setup(cloth, col, th); last = key; }
    const r = await __tc.view(px, ci, cj, n);
    g.drawImage(r.c, 20 + S, y);
    times.push(cloth + ' ' + what + ': ' + JSON.stringify(r.t));
    g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(f + ' (left) / ' + cloth + ' on the canvas, ' + what + ', ' + px + ' px a cell (right)', 10, y + S + 17);
  }
  return { png: cvs.toDataURL('image/png'), times };
};
`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await serve(), port = srv.address().port;
  const c = await L.open('http://127.0.0.1:' + port + '/index.html?regress=1', { size: '1600,1000' });
  try {
    let ok = false;
    for (let i = 0; i < 100 && !ok; i++) { await L.sleep(200); try { ok = await c.eval('!!(window.typegen && typeof tzStitchPaint === "function")', 5000); } catch (e) { /* loading */ } }
    if (!ok) throw new Error('the app did not load');
    await c.eval(PAGE + ';1');
    for (const px of [96, 32]) {
      const r = await c.eval(`__tc.sheet(${px})`, 300000);
      const file = path.join(out, `compare-${tag}-${px}.png`);
      fs.writeFileSync(file, Buffer.from(r.png.split(',')[1], 'base64'));
      console.log(file); for (const t of r.times) console.log('  ' + t);
    }
  } finally { c.close(); srv.close(); setTimeout(() => process.exit(0), 1200); }
})().catch(e => { console.error(e); process.exit(1); });
