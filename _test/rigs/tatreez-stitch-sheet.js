// Tatreez Stitched look, thread pictures: node _test/rigs/tatreez-stitch-sheet.js  (PowerShell; real clock, headless Edge)
// Serves the worktree on a free localhost port, opens the app with ?regress=1 and draws tzThreadPic (app-tatreez-stitch.js)
// into sheets in passes/tatreez/stitched/: threads.png (madder red, black, indigo, gold, white, green at cells 12, 24, 48,
// 96 px, fills and single stitches, on a light and a dark cloth colour; strands 1/2/3 x sheen 0 / 0.5 / 1), compare.png
// (crops of references/tatreez/ beside a fill drawn at the same cell size), and the build time of one picture.
'use strict';
const path = require('path'), fs = require('fs'), http = require('http'), L = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'passes', 'tatreez', 'stitched');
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
const COLS = [['madder', '#a3201d'], ['black', '#1c1a1a'], ['indigo', '#283a78'], ['gold', '#d49a1c'], ['white', '#f1eee6'], ['green', '#2f7a3c']];
const pick = (i, j) => ((i * 73856093) ^ (j * 19349663)) >>> 0;
function fill(c, x0, y0, color, px, n, m, opts) {
  const off = (Math.ceil(px * 1.5) - px) / 2;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) c.drawImage(tzThreadPic(color, px, 'x', opts, pick(i, j) % TZ_VARIANTS), x0 + i * px - off, y0 + j * px - off);
}
function one(c, x0, y0, color, px, kind, opts, v) { const off = (Math.ceil(px * 1.5) - px) / 2; c.drawImage(tzThreadPic(color, px, kind, opts, v), x0 - off, y0 - off); }
function label(c, t, x, y, col) { c.fillStyle = col; c.font = '12px sans-serif'; c.fillText(t, x, y); }
function threads() {
  const W = 1180, RH = 170, cv = document.createElement('canvas'); cv.width = W * 2 + 20; cv.height = 40 + RH * 6 + 260;
  const c = cv.getContext('2d'); c.fillStyle = '#888'; c.fillRect(0, 0, cv.width, cv.height);
  const opts = { strands: 2, sheen: 0.5, light: 135 };
  [['#efe6d2', '#333'], ['#141414', '#ccc']].forEach(([bg, ink], p) => {
    const X = p * (W + 20); c.fillStyle = bg; c.fillRect(X, 0, W, cv.height);
    label(c, 'flat cloth ' + bg + ' (cloth comes in Task 3); strands 2, sheen 0.5, light 135', X + 10, 18, ink);
    COLS.forEach(([name, col], r) => {
      const y = 40 + r * RH; let x = X + 70;
      label(c, name, X + 8, y + 20, ink);
      fill(c, x, y + 10, col, 12, 6, 6, opts); x += 72 + 24;
      fill(c, x, y + 10, col, 24, 5, 5, opts); x += 120 + 24;
      fill(c, x, y + 10, col, 48, 3, 3, opts); x += 144 + 30;
      one(c, x, y + 10, col, 48, 'x', opts, 0); x += 48 + 40;
      one(c, x, y + 10, col, 96, 'x', opts, 1); x += 96 + 40;
      one(c, x, y + 10, col, 96, '/', opts, 2); x += 96 + 40;
      one(c, x, y + 10, col, 96, '\\', opts, 3);
    });
    const y = 40 + RH * 6 + 10;
    label(c, 'madder, 64 px: strands 1 / 2 / 3 (columns) x sheen 0 / 0.5 / 1 (groups); light 135, then 45 and 300 at the end', X + 8, y, ink);
    let x = X + 20;
    for (const sh of [0, 0.5, 1]) { for (const st of [1, 2, 3]) { one(c, x, y + 40, p ? '#2a6fd0' : '#a3201d', 64, 'x', { strands: st, sheen: sh, light: 135 }, st); x += 96; } x += 20; }
    one(c, x, y + 40, '#a3201d', 64, 'x', { strands: 2, sheen: 0.8, light: 45 }, 0); x += 96;
    one(c, x, y + 40, '#a3201d', 64, 'x', { strands: 2, sheen: 0.8, light: 300 }, 0);
    fill(c, X + 20, y + 140, p ? '#2a6fd0' : '#a3201d', 32, 30, 3, { strands: 2, sheen: p ? 0.9 : 0.4, light: 135 });
  });
  return cv.toDataURL('image/png');
}
async function compare() {
  // crop: [file, sx, sy, size in source px, cells across the crop, thread colour, cloth colour, sheen]
  const crops = [['black-aida.jpg', 560, 420, 230, 6.6, '#118dce', '#101010', 0.85],
    ['macro-floss.jpg', 1000, 560, 260, 6, '#e7b843', '#e9e2c8', 0.35],
    ['macro-floss.jpg', 700, 760, 260, 6.5, '#c9442f', '#e9e2c8', 0.35],
    ['ramallah-leech.jpg', 300, 1220, 190, 8, '#8a231c', '#e8dfcc', 0.45]];
  const S = 384, cv = document.createElement('canvas'); cv.width = S * 2 + 30; cv.height = crops.length * (S + 30) + 10;
  const c = cv.getContext('2d'); c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
  for (let k = 0; k < crops.length; k++) {
    const [f, sx, sy, ss, cells, col, bg, sheen] = crops[k], y = 10 + k * (S + 30);
    const im = new Image(); im.src = '/references/tatreez/' + f; await im.decode();
    c.drawImage(im, sx, sy, ss, ss, 10, y, S, S);
    const px = Math.round(S / cells);
    c.fillStyle = bg; c.fillRect(20 + S, y, S, S);
    c.save(); c.beginPath(); c.rect(20 + S, y, S, S); c.clip();
    fill(c, 20 + S - px / 2, y - px / 2, col, px, Math.ceil(cells) + 2, Math.ceil(cells) + 2, { strands: 2, sheen, light: 135 });
    c.restore();
    label(c, f + ' (left) / render ' + px + ' px a cell, flat cloth (right)', 10, y + S + 18, '#fff');
  }
  return cv.toDataURL('image/png');
}
function timing() {
  const t = {};
  for (const px of [24, 48, 96]) {
    TZ_THREAD_PICS.clear(); const t0 = performance.now(); let n = 0;
    for (const col of ['#a3201d', '#283a78', '#d49a1c']) for (let v = 0; v < TZ_VARIANTS; v++) { tzThreadPic(col, px, 'x', { strands: 2, sheen: 0.5, light: 135 }, v); n++; }
    t[px] = +((performance.now() - t0) / n).toFixed(2);
  }
  const a = tzThreadPic('#a3201d', 48, 'x', { strands: 2, sheen: 0.5, light: 135 }, 2), b = (TZ_THREAD_PICS.clear(), tzThreadPic('#a3201d', 48, 'x', { strands: 2, sheen: 0.5, light: 135 }, 2));
  t.same = a.toDataURL() === b.toDataURL();
  return t;
}
`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await serve(), port = srv.address().port;
  const c = await L.open('http://127.0.0.1:' + port + '/index.html?regress=1', { size: '1400,900' });
  let ok = false;
  for (let i = 0; i < 100 && !ok; i++) { await L.sleep(200); try { ok = await c.eval("typeof tzThreadPic === 'function' && !!window.typegen", 5000); } catch (e) { /* loading */ } }
  if (!ok) throw new Error("the app did not load: " + await c.eval("typeof tzThreadPic + ' ' + typeof window.typegen + ' ' + document.title + ' ' + location.href", 5000).catch(e => e.message));
  await c.eval(PAGE.replace(/^\s*(const|function|async function) /gm, m => m) + '; window.__tz = { threads, compare, timing }; 1');
  const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
  save('threads.png', await c.eval('__tz.threads()'));
  save('compare.png', await c.eval('__tz.compare()'));
  console.log('ms per picture (cell px: ms):', JSON.stringify(await c.eval('__tz.timing()')));
  console.log('written', path.join(out, 'threads.png'), path.join(out, 'compare.png'));
  c.close(); srv.close(); setTimeout(() => process.exit(0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
