// The stitch chart's pure parts (app-tatreez-chart.js): symbols, the model from layer parts, finished size, skeins,
// the page split and the pages as SVG, written as a PDF by TGPdf. Run: node --test _test/tatreez-chart.test.js
const test = require('node:test'), assert = require('node:assert');
const path = require('path'), zlib = require('zlib');
const C = require(path.join(__dirname, '..', 'app-tatreez-chart.js'));
const TGPdf = require(path.join(__dirname, '..', 'pdfwrite.js'));

// a part as the app hands it over (tzChartPart): a layer's cells, grid size, threads and the motifs it shows
const rect = (cols, rows, t = (i, j) => 0, s = () => 'x', at = [0, 0]) => {
  const cells = new Map();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cells.set((i + at[0]) + ',' + (j + at[1]), { t: t(i, j), s: s(i, j) });
  return cells;
};
const RED = { color: '#a3201d', name: 'Madder red' }, GREEN = { color: '#3d6b35', code: 'DMC 3346' }, BLACK = { color: '#111111' };
const big = () => C.tzChartJoin([{ w: 4, cells: rect(58, 83, (i, j) => (i < 20 ? 0 : j < 40 ? 1 : 2), (i, j) => (i === 57 && j < 5 ? '/' : 'x')), threads: [RED, GREEN, BLACK], motifs: [{ name: 'Eight-pointed star', source: 'traditional' }] }]);

test('TZ_SYMBOLS: 40 distinct shapes in the unit square, as path data', () => {
  assert.strictEqual(C.TZ_SYMBOLS.length, 40);
  assert.strictEqual(new Set(C.TZ_SYMBOLS).size, 40);
  for (const d of C.TZ_SYMBOLS) {
    assert.ok(TGPdf.pathOps(d).length > 2, 'a symbol draws nothing: ' + d);
    for (const v of d.match(/-?\d*\.?\d+/g).map(Number)) assert.ok(v >= 0 && v <= 1, 'outside the unit square: ' + v);
  }
});

test('a 58 x 83 model at 14 count is 4.14 x 5.93 in', () => {
  const m = big();
  assert.ok(!m.error, m.error);
  assert.deepStrictEqual(m.size, [58, 83]);
  const f = C.tzChartFinished(m, { fabric: 14 });
  assert.deepStrictEqual(f.in, [4.14, 5.93]);
  assert.deepStrictEqual(f.cm, [10.52, 15.06]);
  assert.deepStrictEqual(C.tzChartFinished(m, { fabric: 28, overTwo: true }).in, [4.14, 5.93], 'over two on 28 is 14 a inch');
});

test('A4 pages split with a 3-cell overlap cover every cell, labelled', () => {
  const m = big(), L = C.tzChartLayout(m, { page: [595.28, 841.89] });
  assert.ok(L.pages.length >= 2, 'one page for 58 x 83');
  const seen = new Set();
  for (const p of L.pages) for (let r = p.r0; r < p.r1; r++) for (let c = p.c0; c < p.c1; c++) seen.add(c + ',' + r);
  assert.strictEqual(seen.size, 58 * 83, 'cells not on any page');
  const cuts = (k0, k1) => [...new Set(L.pages.map(p => p[k0] + '-' + p[k1]))].map(s => s.split('-').map(Number)).sort((a, b) => a[0] - b[0]);
  for (const band of [cuts('c0', 'c1'), cuts('r0', 'r1')]) for (let k = 1; k < band.length; k++) assert.strictEqual(band[k - 1][1] - band[k][0], 3, 'overlap is not 3 cells');
  const svgs = C.tzChartPages(m, { page: [595.28, 841.89] });
  assert.strictEqual(svgs.length, L.pages.length + L.keyPages);
  const p = L.pages[1];
  assert.ok(svgs[1].includes(`Page 2 of ${svgs.length} (rows ${p.r0 + 1}–${p.r1}, columns ${p.c0 + 1}–${p.c1})`), 'page label');
  assert.ok(svgs[0].startsWith('<svg') && /viewBox="0 0 595.28 841.89"/.test(svgs[0]));
});

test('every thread gets its own symbol; more than 40 threads is refused', () => {
  const threads = Array.from({ length: 40 }, (_, k) => ({ color: '#' + (k * 6).toString(16).padStart(2, '0') + '4080' }));
  const m = C.tzChartJoin([{ w: 2, cells: rect(40, 1, i => i), threads, motifs: [] }], (h, t) => { h.tzThreads.push(t); return h.tzThreads.length - 1; });
  assert.ok(!m.error, m.error);
  assert.strictEqual(new Set(m.threads.map(t => t.sym)).size, 40);
  const m41 = C.tzChartJoin([{ w: 2, cells: rect(41, 1, i => i), threads: [...threads, RED], motifs: [] }], (h, t) => { h.tzThreads.push(t); return h.tzThreads.length - 1; });
  assert.ok(m41.error && /40/.test(m41.error));
});

test('the key: stitch counts sum to the cells, skeins rounded up, size and motifs listed', () => {
  const m = big(), sum = m.threads.reduce((s, t) => s + t.stitches, 0);
  assert.strictEqual(sum, m.cells.size);
  assert.strictEqual(m.threads[2].half, 0);
  assert.strictEqual(m.threads.reduce((s, t) => s + t.half, 0), 5);
  const svgs = C.tzChartPages(m, { fabric: 14 }), key = svgs[svgs.length - 1];
  for (const t of m.threads) assert.ok(key.includes('>' + t.stitches.toLocaleString('en') + '<'), 'count missing: ' + t.stitches);
  assert.ok(key.includes('DMC 3346') && key.includes('Madder red') && key.includes('#111111'));
  assert.ok(key.includes('4.14 × 5.93 in') && key.includes('10.52 × 15.06 cm') && key.includes('58 × 83'));
  assert.ok(key.includes('Eight-pointed star'));
  // skeins: stitches x thread per stitch / 8 m, rounded up; more thread on coarser fabric
  assert.strictEqual(C.tzChartSkeins(0, 14), 0);
  assert.strictEqual(C.tzChartSkeins(1, 14), 1);
  assert.ok(C.tzChartSkeins(5000, 11) > C.tzChartSkeins(5000, 18));
  assert.strictEqual(C.tzChartSkeins(5000, 14), Math.ceil(5000 * C.tzChartThreadPerStitch(14) / 8));
});

test('several layers: one cell size, threads merged, the upper layer wins, unused threads left out', () => {
  const near = { color: '#a8251f' };      // (within RGB distance 12 of the red)
  const lower = { w: 4, cells: rect(4, 4, () => 0), threads: [RED, GREEN], motifs: [{ name: 'Rose', source: 'traditional' }] };
  const upper = { w: 4, cells: rect(2, 2, () => 1, () => 'x', [3, 3]), threads: [BLACK, near], motifs: [{ name: 'Mine', source: 'user' }] };
  const m = C.tzChartJoin([lower, upper]);
  assert.ok(!m.error, m.error);
  assert.deepStrictEqual(m.size, [5, 5]);
  assert.strictEqual(m.threads.length, 1, 'the green is unused, the near red is the red: ' + JSON.stringify(m.threads));
  assert.strictEqual(m.threads[0].stitches, 16 + 3);
  assert.deepStrictEqual(m.motifs.map(x => x.name), ['Rose', 'Mine']);
  const off = C.tzChartJoin([lower, { ...upper, w: 6 }]);
  assert.ok(off.error && /stitch size/.test(off.error));
  assert.ok(C.tzChartJoin([]).error);
});

test('one layer: two close threads stay two in the key; a later layer still matches into them', () => {
  const near = { color: '#a8251f' };      // (within RGB distance 12 of the red)
  const one = { w: 4, cells: rect(4, 1, i => (i < 2 ? 0 : 1)), threads: [RED, near], motifs: [] };
  const m = C.tzChartJoin([one]);
  assert.ok(!m.error, m.error);
  assert.deepStrictEqual(m.threads.map(t => [t.color, t.stitches]), [['#a3201d', 2], ['#a8251f', 2]]);
  const upper = { w: 4, cells: rect(1, 1, () => 0, () => 'x', [0, 1]), threads: [{ color: '#a5221e' }], motifs: [] };
  const two = C.tzChartJoin([one, upper]);
  assert.strictEqual(two.threads.length, 2, 'the later layer joins an existing thread: ' + JSON.stringify(two.threads));
});

test('the pages as a PDF: TGPdf writes their text as Helvetica, one page each', async () => {
  const m = big(), svgs = C.tzChartPages(m, {});
  const pages = svgs.map(s => TGPdf.pageFromSvg(s, { ptPerUnit: 1 }));
  assert.ok(pages.every(p => p.fonts));
  const pdf = Buffer.from(await TGPdf.build({ title: 'chart', pages }, b => zlib.deflateSync(b))).toString('latin1');
  assert.strictEqual((pdf.match(/\/Type \/Page /g) || []).length, svgs.length);
  assert.ok(/\/BaseFont \/Helvetica \/Encoding \/WinAnsiEncoding/.test(pdf));
  const one = TGPdf.svgToPage('<svg viewBox="0 0 100 50"><text x="50" y="20" font-size="10" text-anchor="middle" fill="#ff0000">Page 1–2 × 3</text></svg>');
  assert.ok(one.fonts && /BT \/F1 10 Tf 1 0 0 -1 [\d.]+ 20 Tm \(Page 1\\2262 \\327 3\) Tj ET/.test(one.content), one.content);
});
