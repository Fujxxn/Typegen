// Tatreez Stitched look, thread pictures: node _test/rigs/tatreez-stitch-sheet.js  (PowerShell; real clock, headless Edge)
// Serves the worktree on a free localhost port, opens the app with ?regress=1 and draws tzThreadPic (app-tatreez-stitch.js)
// into sheets in passes/tatreez/stitched/: threads.png (madder red, black, indigo, gold, white, green at cells 12, 24, 48,
// 96 px, fills and single stitches, on a light and a dark cloth colour; strands 1/2/3 x sheen 0 / 0.5 / 1), compare.png
// (crops of references/tatreez/ beside a fill drawn at the same cell size), compare-48.png / compare-96.png (black-aida and
// ramallah-leech at 48 and 96 px a cell), fill-10x10.png (mixed variants), and the build time of one picture.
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
// every shadow first, then every thread (as Task 4 stamps them); a picture says its own cell px and offset
function stamp(c, pic, x, y, px) { const k = px / pic.tzPx; c.drawImage(pic, x - pic.tzOff * k, y - pic.tzOff * k, pic.width * k, pic.height * k); }
function fill(c, x0, y0, color, px, n, m, opts, kind = 'x') {
  for (const layer of ['shadow', 'thread'])
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) stamp(c, tzThreadPic(color, px, kind, { ...opts, layer }, pick(i, j) % TZ_VARIANTS), x0 + i * px, y0 + j * px, px);
}
function one(c, x0, y0, color, px, kind, opts, v) { for (const layer of ['shadow', 'thread']) stamp(c, tzThreadPic(color, px, kind, { ...opts, layer }, v), x0, y0, px); }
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
async function scales() {
  // [file, sx, sy, source px a cell, cells shown, thread colour, cloth colour, sheen]
  const refs = [['black-aida.jpg', 560, 420, 34.8, 6, '#118dce', '#101010', 0.85], ['ramallah-leech.jpg', 300, 1220, 23.75, 6, '#8a231c', '#e8dfcc', 0.45]];
  const out = [];
  for (const px of [48, 96]) {
    const n = px === 48 ? 8 : 4, S = n * px, cv = document.createElement('canvas'); cv.width = S * 2 + 30; cv.height = refs.length * (S + 30) + 10;
    const c = cv.getContext('2d'); c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
    for (let k = 0; k < refs.length; k++) {
      const [f, sx, sy, cpx, , col, bg, sheen] = refs[k], y = 10 + k * (S + 30);
      const im = new Image(); im.src = '/references/tatreez/' + f; await im.decode();
      c.drawImage(im, sx, sy, n * cpx, n * cpx, 10, y, S, S);
      c.fillStyle = bg; c.fillRect(20 + S, y, S, S);
      c.save(); c.beginPath(); c.rect(20 + S, y, S, S); c.clip();
      fill(c, 20 + S - px / 2, y - px / 2, col, px, n + 2, n + 2, { strands: 2, sheen, light: 135 });
      c.restore();
      label(c, f + ' / render, ' + px + ' px a cell', 10, y + S + 18, '#fff');
    }
    out.push(cv.toDataURL('image/png'));
  }
  // the main sheet: a 10 x 10 fill of mixed variants beside the reference crops at the same cell size (48 and 96 px),
  // and a single cross at 128 px on its own
  for (const px of [48, 96]) {
    // the generated macro (thread texture only, not its geometry: NOTES.md) has 6 cells across at ~197 px each
    const all = refs.concat([['generated-floss-macro.png', 40, 40, 197, 6, '#9a2422', '#e8dfcc', 0.15]]);
    const n = 10, S = n * px, cv = document.createElement('canvas'); cv.width = S * 2 + 30 + 128 * 1.5 + 20; cv.height = all.length * (S + 30) + 10;
    const c = cv.getContext('2d'); c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
    for (let k = 0; k < all.length; k++) {
      const [f, sx, sy, cpx, , col, bg, sheen] = all[k], y = 10 + k * (S + 30);
      const im = new Image(); im.src = '/references/tatreez/' + f; await im.decode();
      const nc = Math.min(n, Math.floor((im.naturalWidth - sx) / cpx), Math.floor((im.naturalHeight - sy) / cpx));
      c.drawImage(im, sx, sy, nc * cpx, nc * cpx, 10, y, nc * px, nc * px);
      c.fillStyle = bg; c.fillRect(20 + S, y, S, S);
      c.save(); c.beginPath(); c.rect(20 + S, y, S, S); c.clip();
      fill(c, 20 + S, y, col, px, n, n, { strands: 2, sheen, light: 135 });
      c.restore();
      label(c, f + ' / 10 x 10 fill, ' + px + ' px a cell', 10, y + S + 18, '#fff');
      const x1 = 30 + 2 * S, one = 128 * 1.5;
      c.fillStyle = bg; c.fillRect(x1, y, one, one);
      fill(c, x1 + 32, y + 32, col, 128, 1, 1, { strands: 2, sheen, light: 135 });
      label(c, 'one cross, 128 px', x1, y + one + 18, '#fff');
    }
    out.push(cv.toDataURL('image/png'));
  }
  return out;
}
function timing() {
  const t = {};
  for (const px of [24, 48, 96, 128]) {
    TZ_THREAD_PICS.clear(); const t0 = performance.now(); let n = 0;
    for (const col of ['#a3201d', '#283a78', '#d49a1c']) for (let v = 0; v < TZ_VARIANTS; v++) { tzThreadPic(col, px, 'x', { strands: 2, sheen: 0.5, light: 135 }, v); n++; }
    t[px] = +((performance.now() - t0) / n).toFixed(2);
  }
  const a = tzThreadPic('#a3201d', 48, 'x', { strands: 2, sheen: 0.5, light: 135 }, 2), b = (TZ_THREAD_PICS.clear(), tzThreadPic('#a3201d', 48, 'x', { strands: 2, sheen: 0.5, light: 135 }, 2));
  t.same = a.toDataURL() === b.toDataURL();
  TZ_THREAD_PICS.clear(); let t0 = performance.now();
  for (let v = 0; v < TZ_VARIANTS; v++) tzThreadPic('#a3201d', 48, 'x', { layer: 'shadow' }, v);
  t.shadow48 = +((performance.now() - t0) / TZ_VARIANTS).toFixed(2);
  const big = tzThreadPic('#A3201D', 400, 'x', {}, 0), sh = tzThreadPic('#a3201d', 400, 'x', { layer: 'shadow' }, 0);
  t.cap = [big.tzPx, big.tzOff, big.width, sh !== big, tzThreadPic('#a3201d', 128, 'x', {}, 0) === big];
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
  await c.eval(PAGE + '; window.__tz = { threads, compare, scales, timing }; 1');
  const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
  save('threads.png', await c.eval('__tz.threads()'));
  save('compare.png', await c.eval('__tz.compare()'));
  const sc = await c.eval('__tz.scales()');
  save('compare-48.png', sc[0]); save('compare-96.png', sc[1]); save('fill-10x10.png', sc[2]); save('fill-10x10-96.png', sc[3]);
  console.log('ms per picture (cell px: ms):', JSON.stringify(await c.eval('__tz.timing()')));
  console.log('written', out, ['threads', 'compare', 'compare-48', 'compare-96', 'fill-10x10', 'fill-10x10-96'].map(n => n + '.png').join(' '));
  c.close(); srv.close(); setTimeout(() => process.exit(0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
