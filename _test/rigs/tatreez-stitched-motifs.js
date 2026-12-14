// The built-in Tatreez motifs in the Stitched look: node _test/rigs/tatreez-stitched-motifs.js [cellPx]  (PowerShell; headless Edge)
// Serves the worktree on a free localhost port, opens the app (?regress=1), packs all of TZ_MOTIFS into one stitched layer
// (each motif in its own threads, a gap of 3 cells between them) and exports it with designPNG (every picture built at the
// export's cell size, cellPx, default 24) twice: on cream linen and on black linen. The two exports, each motif's name under
// it, go one above the other into passes/tatreez/stitched/motifs.png, with the export times.
'use strict';
const path = require('path'), fs = require('fs'), http = require('http'), L = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'passes', 'tatreez', 'stitched');
const cellPx = +process.argv[2] || 24;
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
window.__tm = async function (cellPx) {
  const T = window.typegen, W = 4, GAP = 3, MAXW = 64, M = 3;
  const motifs = TZ_MOTIFS.map(m => TGTatreez.cleanMotif(m));
  // pack: rows of motifs at most MAXW cells wide, each motif's threads mapped into one list of colours
  const colours = [], ci = c => { let k = colours.indexOf(c); if (k < 0) { k = colours.length; colours.push(c); } return k; };
  const cells = [], place = []; let x = 0, y = 0, rowH = 0;
  for (const m of motifs) {
    if (x + m.w > MAXW && x > 0) { x = 0; y += rowH + GAP + 2; rowH = 0; }
    for (const c of m.cells) cells.push([x + c[0], y + c[1], ci((m.threads[c[2]] || m.threads[0]).color), c[3] || 'x']);
    place.push([m.name, x, y, m.w, m.h]);
    x += m.w + GAP; rowH = Math.max(rowH, m.h);
  }
  const shots = [], times = [];
  for (const [cloth, clothColor] of [['linen', '#efe6d2'], ['linen', '#161514']]) {
    const st = { id: 'a', w: W, s: 1, brush: 'tatreez', seed: 1, pts: [0.5 * W, 0.5 * W], tz: { op: 'text', cells, text: { s: '', family: '', rows: 1 } } };
    const layer = { id: 'Lm', kind: 'ink', name: 'Motifs', visible: true, locked: false, opacity: 1, cells: [], paths: [],
      tzThreads: colours.map(color => ({ color })), tzLook: { look: 'stitched', cloth, clothColor, margin: M }, strokes: [st] };
    const proj = { app: 'typegen', version: 1, name: 'stitched-motifs', brushes: T.font.brushes, brushVersion: 53, wildBrush: 1, tatreezBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Lm', bg: '#ffffff', layers: [layer] } };
    await T.openProject(JSON.stringify(proj));
    await new Promise(r => setTimeout(r, 200));
    const B = inkBounds(T.font.design.layers[0]), t0 = performance.now(), png = designPNG(cellPx / W);
    times.push(clothColor + ': ' + Math.round(performance.now() - t0) + ' ms, ' + png.width + ' x ' + png.height);
    shots.push({ png, B });
  }
  // one sheet: the two exports one above the other, names under the motifs (the export starts at the piece's shown bounds)
  const LAB = 16, wd = Math.max(...shots.map(s => s.png.width)), hs = shots.map(s => s.png.height);
  const cv = document.createElement('canvas'); cv.width = wd + 20; cv.height = hs.reduce((a, b) => a + b + 20, 10);
  const g = cv.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, cv.width, cv.height);
  let oy = 10;
  for (const s of shots) {
    g.drawImage(s.png, 10, oy);
    const k = s.png.width / (s.B[2] - s.B[0]);
    g.font = '600 ' + Math.round(1.4 * cellPx) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    for (const [name, x, y, w, h] of place) {
      const cx = 10 + ((x + w / 2) * W - s.B[0]) * k, ty = oy + ((y + h) * W - s.B[1]) * k + 4;
      g.fillStyle = s === shots[0] ? '#3a2f25' : '#e8e0d0'; g.fillText(name, cx, ty, Math.max(w * W * k + 2 * GAP * W * k, 8 * cellPx));
    }
    oy += s.png.height + 20;
  }
  return { png: cv.toDataURL('image/png'), times, motifs: motifs.length };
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
    const r = await c.eval(`__tm(${cellPx})`, 300000);
    const file = path.join(out, 'motifs.png');
    fs.writeFileSync(file, Buffer.from(r.png.split(',')[1], 'base64'));
    console.log(file + ' (' + r.motifs + ' motifs)'); for (const t of r.times) console.log('  ' + t);
  } finally { c.close(); srv.close(); setTimeout(() => process.exit(0), 1200); }
})().catch(e => { console.error(e); process.exit(1); });
