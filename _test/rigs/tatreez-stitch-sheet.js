// Tatreez Stitched look, thread pictures: node _test/rigs/tatreez-stitch-sheet.js  (PowerShell; real clock, headless Edge)
// Serves the worktree on a free localhost port, opens the app with ?regress=1 and draws tzThreadPic (app-tatreez-stitch.js)
// into sheets in passes/tatreez/stitched/: threads.png (madder red, black, indigo, gold, white, green at cells 12, 24, 48,
// 96 px, fills and single stitches, on a light and a dark cloth colour; strands 1/2/3 x sheen 0 / 0.5 / 1), compare.png
// (crops of references/tatreez/ beside a fill drawn at the same cell size), compare-48.png / compare-96.png (black-aida and
// ramallah-leech at 48 and 96 px a cell), fill-10x10.png (mixed variants), and the build time of one picture.
// The cloth (tzClothTile): cloth.png (linen and aida in cream, black, indigo, white at 12 / 24 / 48 / 96 px a cell, a
// 3 x 3 of crosses on each; a 3 x 3 tiling for seams; grid lines at i * w over it; crops of the reference cloth beside
// the tile at the same cell size; a 10 x 10 fill on each cloth), cloth-fill.png (the fills at 96 px), with the numbers:
// seam step against the steps inside, where the darkest 10 % near each corner sit, ms per tile.
// Only the cloth: node _test/rigs/tatreez-stitch-sheet.js --cloth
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
// the cloth, as Task 4 lays it: a pattern anchored at the grid origin, scaled cellPx / tile.tzPx
function clothFill(c, x0, y0, w, h, cloth, color, px) {
  const t = tzClothTile(cloth, color, px), k = px / t.tzPx, pat = c.createPattern(t, 'repeat');
  pat.setTransform(new DOMMatrix([k, 0, 0, k, x0, y0]));
  c.save(); c.fillStyle = pat; c.fillRect(x0, y0, w, h); c.restore();
}
const CLOTHS = [['cream', '#efe6d2'], ['black', '#141414'], ['indigo', '#283a78'], ['white', '#f4f2ee']];
const onCloth = col => (col === '#141414' || col === '#283a78' ? ['#f1eee6', '#d49a1c'] : ['#a3201d', '#1c1a1a']);
async function cloth() {
  const PXS = [12, 24, 48, 96], SW = 300, G = 14, out = [];
  const W = 110 + PXS.length * (SW + G), cv = document.createElement('canvas'); cv.width = Math.max(W, 1720); cv.height = 40 + 8 * (SW + 30) + 2200;
  const c = cv.getContext('2d'); c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
  const opts = { strands: 2, sheen: 0.5, light: 135 };
  label(c, 'tzClothTile: linen / aida x cream, black, indigo, white x 12, 24, 48, 96 px a cell; 3 x 3 crosses lined up with the holes', 10, 18, '#fff');
  let y = 34;
  for (const cl of ['linen', 'aida']) for (const [name, col] of CLOTHS) {
    label(c, cl + ' ' + name, 8, y + 20, '#fff');
    PXS.forEach((px, j) => {
      const x = 110 + j * (SW + G);
      clothFill(c, x, y, SW, SW, cl, col, px);
      const n = Math.max(1, Math.floor(SW / px)), o = Math.max(1, Math.floor(n / 2) - 1);
      const th = onCloth(col)[(j + (cl === 'aida')) % 2];
      if (n >= 5) { c.save(); c.beginPath(); c.rect(x, y, SW, SW); c.clip(); fill(c, x + o * px, y + o * px, th, px, 3, 3, opts); c.restore(); }
      else { c.save(); c.beginPath(); c.rect(x, y, SW, SW); c.clip(); fill(c, x + px, y + px, th, px, 1, 1, opts); c.restore(); }
    });
    y += SW + 30;
  }
  // seams: each tile 3 x 3 at 48 px, with a red tick outside at the tile edges; alignment: grid lines at i * w
  label(c, '3 x 3 tiles (ticks: tile edges) / grid lines at i * w (48 px)', 10, y + 14, '#fff'); y += 24;
  let x = 10;
  for (const [cl, col] of [['linen', '#efe6d2'], ['aida', '#141414'], ['linen', '#283a78']]) {
    const t = tzClothTile(cl, col, 48), S = t.width;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) c.drawImage(t, x + i * S, y + j * S);
    c.fillStyle = '#f00'; for (let i = 0; i <= 3; i++) { c.fillRect(x + i * S - 1, y - 8, 2, 6); c.fillRect(x - 8, y + i * S - 1, 6, 2); }
    x += 3 * S + 20;
    if (x > cv.width - 3 * S) break;
  }
  y += 3 * 8 * 48 + 20;
  x = 10;
  for (const [cl, col] of [['linen', '#efe6d2'], ['aida', '#efe6d2'], ['aida', '#141414']]) {
    clothFill(c, x, y, 480, 480, cl, col, 48);
    c.strokeStyle = 'rgba(255,0,0,0.55)'; c.lineWidth = 1;
    for (let i = 0; i <= 10; i++) { c.beginPath(); c.moveTo(x + i * 48 + 0.5, y); c.lineTo(x + i * 48 + 0.5, y + 480); c.moveTo(x, y + i * 48 + 0.5); c.lineTo(x + 480, y + i * 48 + 0.5); c.stroke(); }
    x += 500;
  }
  y += 500;
  // the reference cloth at 48 px a cell beside the tile: [file, sx, sy, source px a cell, cloth, colour]
  const refs = [['ramallah-leech.jpg', 790, 860, 23.75, 'linen', '#e8dfcc'], ['black-aida.jpg', 20, 2310, 34.8, 'aida', '#141414'], ['surif-front-back.jpg', 0, 0, 0, 'linen', '#e6dcc6']];
  label(c, 'reference cloth (left) / tile (right), 48 px a cell', 10, y + 14, '#fff'); y += 24; x = 10;
  for (const [f, sx, sy, cpx, cl, col] of refs) {
    if (!cpx) continue;
    const im = new Image(); im.src = '/references/tatreez/' + f; await im.decode();
    const n = 6; c.drawImage(im, sx, sy, n * cpx, n * cpx, x, y, n * 48, n * 48);
    clothFill(c, x + n * 48 + 6, y, n * 48, n * 48, cl, col, 48);
    x += 2 * n * 48 + 30;
  }
  y += 6 * 48 + 20;
  const tr = document.createElement('canvas'); tr.width = cv.width; tr.height = y; tr.getContext('2d').drawImage(cv, 0, 0);
  return tr;
}
async function clothSheets() {
  const a = await cloth();
  // 10 x 10 fills on each cloth at 96 px (and 48 px), 2 cells of cloth round them
  const sets = [['linen', '#efe6d2', '#a3201d', 0.45], ['aida', '#141414', '#118dce', 0.85], ['linen', '#283a78', '#f1eee6', 0.5], ['aida', '#efe6d2', '#a3201d', 0.45], ['linen', '#141414', '#d49a1c', 0.6], ['aida', '#f4f2ee', '#283a78', 0.5]];
  const mk = px => {
    const n = 14, S = n * px, cols = 3, cv = document.createElement('canvas'); cv.width = cols * (S + 10) + 10; cv.height = Math.ceil(sets.length / cols) * (S + 30) + 10;
    const c = cv.getContext('2d'); c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
    sets.forEach(([cl, col, th, sheen], k) => {
      const x = 10 + (k % cols) * (S + 10), y = 10 + Math.floor(k / cols) * (S + 30);
      clothFill(c, x, y, S, S, cl, col, px);
      fill(c, x + 2 * px, y + 2 * px, th, px, 10, 10, { strands: 2, sheen, light: 135 });
      label(c, cl + ' ' + col + ', ' + th + ', ' + px + ' px a cell', x, y + S + 18, '#fff');
    });
    return cv.toDataURL('image/png');
  };
  return [a.toDataURL('image/png'), mk(96), mk(48)];
}
// the numbers: seams, holes on the grid, ms per tile
function clothNumbers() {
  const r = { ms: {}, seam: {}, hole: {} };
  for (const cl of ['aida', 'linen']) { TZ_CLOTH_TILES.clear(); tzClothTile(cl, '#808080', 48); tzClothTile(cl, '#808080', 96); }   // warm up
  for (const [cl, px] of [['aida', 96], ['aida', 48], ['linen', 48], ['linen', 96], ['linen', 128], ['aida', 12], ['linen', 12]]) {
    TZ_CLOTH_TILES.clear(); const t0 = performance.now(); let n = 0;
    for (const col of ['#efe6d2', '#141414', '#283a78']) { tzClothTile(cl, col, px); n++; }
    r.ms[cl + px] = +((performance.now() - t0) / n).toFixed(1);
  }
  for (const [cl, col, px] of [['linen', '#efe6d2', 48], ['aida', '#efe6d2', 48], ['aida', '#141414', 48], ['linen', '#141414', 24], ['aida', '#283a78', 12], ['linen', '#efe6d2', 96]]) {
    const t = tzClothTile(cl, col, px), S = t.width, d = t.getContext('2d').getImageData(0, 0, S, S).data;
    const L = (x, y) => { const i = (((y + S) % S) * S + ((x + S) % S)) * 4; return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; };
    // seam: mean step across the wrap (column S-1 -> 0) against the mean step across the cell sides inside (column
    // i*px-1 -> i*px: the same place in the weave), so 1 means the wrap is like any other cell side
    let sw = 0, si = 0, ni = 0;
    for (let y = 0; y < S; y++) { sw += Math.abs(L(S - 1, y) - L(0, y)) + Math.abs(L(y, S - 1) - L(y, 0)); for (let x = px; x < S; x += px) { si += Math.abs(L(x, y) - L(x - 1, y)) + Math.abs(L(y, x) - L(y, x - 1)); ni += 2; } }
    const key = cl + ' ' + col + ' ' + px;
    r.seam[key] = +(sw / (2 * S) / (si / ni)).toFixed(2);
    // holes: around each cell corner (a window half a cell across), the darkest 10 %: their centre against the corner, in cells
    let worst = 0, sum = 0, nn = 0;
    const cells = t.tzCells;
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const cx = i * px, cy = j * px, h = Math.max(2, Math.round(px / 4)), v = [];
      for (let dy = -h; dy < h; dy++) for (let dx = -h; dx < h; dx++) v.push([L(cx + dx, cy + dy), dx + 0.5, dy + 0.5]);
      v.sort((a, b) => a[0] - b[0]);
      const m = Math.max(1, Math.round(v.length * 0.1)); let mx = 0, my = 0;
      for (let q = 0; q < m; q++) { mx += v[q][1]; my += v[q][2]; }
      const off = Math.hypot(mx / m, my / m) / px; worst = Math.max(worst, off); sum += off; nn++;
    }
    r.hole[key] = { mean: +(sum / nn).toFixed(3), worst: +worst.toFixed(3) };
  }
  TZ_CLOTH_TILES.clear();
  const a = tzClothTile('aida', '#EFE6D2', 400), b = tzClothTile('aida', '#efe6d2', 128);
  r.cap = [a.tzPx, a.tzCells, a.width, a === b];
  const u = a.toDataURL(); TZ_CLOTH_TILES.clear(); r.same = tzClothTile('aida', '#efe6d2', 128).toDataURL() === u;
  return r;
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
  await c.eval(PAGE + '; window.__tz = { threads, compare, scales, timing, clothSheets, clothNumbers }; 1');
  const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
  const cl = await c.eval('__tz.clothSheets()', 240000);
  save('cloth.png', cl[0]); save('cloth-fill.png', cl[1]); save('cloth-fill-48.png', cl[2]);
  console.log('cloth:', JSON.stringify(await c.eval('__tz.clothNumbers()', 240000)));
  if (process.argv.includes('--cloth')) { console.log('written', out, 'cloth.png cloth-fill.png cloth-fill-48.png'); c.close(); srv.close(); return setTimeout(() => process.exit(0), 1200); }
  save('threads.png', await c.eval('__tz.threads()'));
  save('compare.png', await c.eval('__tz.compare()'));
  const sc = await c.eval('__tz.scales()');
  save('compare-48.png', sc[0]); save('compare-96.png', sc[1]); save('fill-10x10.png', sc[2]); save('fill-10x10-96.png', sc[3]);
  console.log('ms per picture (cell px: ms):', JSON.stringify(await c.eval('__tz.timing()')));
  console.log('written', out, ['threads', 'compare', 'compare-48', 'compare-96', 'fill-10x10', 'fill-10x10-96'].map(n => n + '.png').join(' '));
  c.close(); srv.close(); setTimeout(() => process.exit(0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
