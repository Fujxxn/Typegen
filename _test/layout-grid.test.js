// TGLayout (layout-grid.js): guide layouts and reading a layout grid from a picture.  node --test _test/layout-grid.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert');
const L = require('../layout-grid.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('layoutLines: columns, gutters, margins and the baseline', () => {
  const r = L.layoutLines([0, 0, 1000, 500], { cols: 4, colGut: 20, rows: 2, rowGut: 10, m: [50, 40, 50, 40], base: 25, baseOff: 5 });
  assert.deepStrictEqual(r.inner, [40, 50, 960, 450]);
  assert.strictEqual(r.cols.length, 4);
  near(r.cols[0][0], 40, 1e-9); near(r.cols[3][1], 960, 1e-9);
  near(r.cols[1][0] - r.cols[0][1], 20, 1e-9, 'gutter');
  near(r.cols[0][1] - r.cols[0][0], (920 - 60) / 4, 1e-9, 'column width');
  near(r.rows[1][0] - r.rows[0][1], 10, 1e-9);
  assert.strictEqual(r.base[0], 55);
  assert.ok(r.base.every((y, i) => i === 0 || Math.abs(y - r.base[i - 1] - 25) < 1e-9));
  assert.ok(r.xs.includes(0) && r.xs.includes(1000) && r.xs.includes(500), 'box edges and centre');
});
test('layoutLines: gutters too wide for the columns fall back to one column', () => {
  const r = L.layoutLines([0, 0, 100, 100], { cols: 10, colGut: 50 });
  assert.strictEqual(r.cols.length, 1);
});
test('presets build layouts', () => {
  for (const k of Object.keys(L.PRESETS)) { const p = L.PRESETS[k](1080, 1080, 1 / 30); assert.ok(p.cols >= 1, k); assert.strictEqual(p.m.length, 4, k); }
});

// a synthetic design: white page, three columns of "text" (rows of small dark letter blocks) and a picture block
function page() {
  const W = 600, H = 400, px = new Uint8ClampedArray(W * H * 4).fill(255);
  const rect = (x, y, w, h, c = 20) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const k = (j * W + i) * 4; px[k] = px[k + 1] = px[k + 2] = c; } };
  const colW = 160, gut = 20, ml = 40;
  for (let c = 0; c < 3; c++) {
    const x0 = ml + c * (colW + gut);
    for (let line = 0; line < 6; line++) {
      const y = 200 + line * 18;
      for (let x = x0; x + 6 <= x0 + colW; x += 8) rect(x, y, 6, 10);      // letters 6 wide, gap 2
    }
  }
  rect(40, 40, 520, 120, 90);                                              // a picture across the top
  return { px, W, H };
}

test('readPicture finds the margins, three columns and the gutter', () => {
  const { px, W, H } = page();
  const g = L.readPicture(px, W, H);
  assert.deepStrictEqual(g.bg, [255, 255, 255]);
  near(g.m[3], 40, 2, 'left margin'); near(g.m[1], 40, 2, 'right margin'); near(g.m[0], 40, 2, 'top margin');
  assert.strictEqual(g.cols, 3);
  near(g.colGut, 20, 6, 'gutter');
  const text = g.blocks.filter(b => b.kind === 'text');
  assert.strictEqual(text.length, 3, 'one block per column');
  assert.ok(text.every(b => b.lines.length === 6), 'six lines each');
  near(g.base, 18, 0.5, 'baseline step');
  assert.ok(g.blocks.some(b => b.kind === 'image'), 'the picture block');
  assert.ok(text.every(b => b.color === '#141414'));
});
// the same page on a poster's backdrop: a green gradient with grain (as a photo, paper or a textured print), no flat colour
function posterPage() {
  const { px, W, H } = page();
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = (j * W + i) * 4;
    if (px[k] !== 255) continue;      // (letters and the picture block stay)
    const t = (i / W + j / H) / 2, n = (rnd() - 0.5) * 70;
    px[k] = 58 + 66 * t + n; px[k + 1] = 107 + 67 * t + n; px[k + 2] = 58 + 32 * t + n;
  }
  return { px, W, H };
}
test('readPicture on a textured gradient: the layout, not the whole picture', () => {
  const { px, W, H } = posterPage();
  const g = L.readPicture(px, W, H);
  near(g.m[3], 40, 3, 'left margin'); near(g.m[1], 40, 3, 'right margin'); near(g.m[0], 40, 3, 'top margin');
  assert.strictEqual(g.cols, 3);
  near(g.colGut, 20, 6, 'gutter');
  const text = g.blocks.filter(b => b.kind === 'text');
  assert.strictEqual(text.length, 3, 'one block per column, no grain read as text: ' + text.length);
  assert.ok(text.every(b => b.lines.length === 6), 'six lines each');
  assert.ok(g.blocks.some(b => b.kind === 'image'), 'the picture block');
});
test('blocksOf: alignment from the line edges, text kept', () => {
  const lines = [{ x: 100, y: 0, w: 200, h: 10, text: 'One' }, { x: 150, y: 14, w: 100, h: 10, text: 'Two' }, { x: 125, y: 28, w: 150, h: 10, text: 'Three' }];
  const [b] = L.blocksOf(lines);
  assert.strictEqual(b.align, 'center');
  assert.strictEqual(b.text, 'One\nTwo\nThree');
  near(b.pitch, 14, 1e-9);
});
test('inferGrid: one block is one column', () => {
  const g = L.inferGrid([{ x: 50, y: 50, w: 300, h: 100, kind: 'text' }], 400, 200);
  assert.strictEqual(g.cols, 1);
  assert.deepStrictEqual(g.m, [50, 50, 50, 50]);
});
