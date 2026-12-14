// TGTatreez (tatreez.js): grid maths, motif turns and symmetry. Run: node --test _test/tatreez.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'tatreez.js'), 'utf8') + '\n;this.T = TGTatreez; this.F = TGTatreezFactory;', ctx);
const T = ctx.T;
const plain = v => JSON.parse(JSON.stringify(v));
const sortCells = c => plain(c).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

test('cellOf floors, also below zero', () => {
  assert.deepStrictEqual(plain(T.cellOf(-0.2, 0.5, 1)), [-1, 0]);
  assert.deepStrictEqual(plain(T.cellOf(2.99, 3, 1)), [2, 3]);
  assert.deepStrictEqual(plain(T.cellOf(25, -1, 10)), [2, -1]);
  assert.strictEqual(T.key(3, -2), '3,-2');
});

test('the factory builds a second, independent copy', () => {
  assert.strictEqual(typeof ctx.F().lineCells, 'function');
});

test('lineCells: every cell a pen crosses, neighbours share an edge, ends included, no repeats', () => {
  for (const [a, b] of [[[0, 0], [3, 1]], [[3, 1], [0, 0]], [[0, 0], [4, 4]], [[2, 2], [2, 2]], [[0, 5], [6, 0]], [[-2, 1], [2, -1]]]) {
    const cells = plain(T.lineCells(a, b));
    assert.deepStrictEqual(cells[0], a);
    assert.deepStrictEqual(cells[cells.length - 1], b);
    assert.strictEqual(new Set(cells.map(c => c.join())).size, cells.length);
    for (let k = 1; k < cells.length; k++) assert.strictEqual(Math.abs(cells[k][0] - cells[k - 1][0]) + Math.abs(cells[k][1] - cells[k - 1][1]), 1);
    // a dense pen along the centre-to-centre line only ever lands in listed cells
    const set = new Set(cells.map(c => c.join()));
    for (let s = 0; s <= 400; s++) {
      const x = a[0] + 0.5 + (b[0] - a[0]) * s / 400, y = a[1] + 0.5 + (b[1] - a[1]) * s / 400;
      assert.ok(set.has(Math.floor(x) + ',' + Math.floor(y)), `${a}->${b} misses ${Math.floor(x)},${Math.floor(y)}`);
    }
  }
});

const L = { w: 2, h: 3, cells: [[0, 0, 0, 'x'], [0, 1, 0, 'x'], [0, 2, 0, 'x'], [1, 2, 1, 'x']] };

test('motifCells: four quarter turns, or two flips, give the original', () => {
  let m = plain(T.motifCells(L, 0, false));
  assert.deepStrictEqual([m.w, m.h], [2, 3]);
  const turned = T.motifCells(L, 90, false);
  assert.deepStrictEqual([turned.w, turned.h], [3, 2]);
  assert.notDeepStrictEqual(sortCells(turned.cells), sortCells(L.cells));
  let cur = L;
  for (let k = 0; k < 4; k++) cur = plain(T.motifCells(cur, 90, false));
  assert.deepStrictEqual(sortCells(cur.cells), sortCells(L.cells));
  assert.deepStrictEqual([cur.w, cur.h], [2, 3]);
  const twice = T.motifCells(T.motifCells(L, 0, true), 0, true);
  assert.deepStrictEqual(sortCells(twice.cells), sortCells(L.cells));
  const r180 = T.motifCells(T.motifCells(L, 180, false), 180, false);
  assert.deepStrictEqual(sortCells(r180.cells), sortCells(L.cells));
});

test('motifCells: a quarter turn is clockwise on a y-down grid, and re-bases to 0,0', () => {
  const r = plain(T.motifCells({ w: 3, h: 1, cells: [[0, 0, 0, 'x']] }, 90, false));
  assert.deepStrictEqual([r.w, r.h], [1, 3]);
  assert.deepStrictEqual(r.cells, [[0, 0, 0, 'x']]);
  const r2 = plain(T.motifCells({ w: 3, h: 1, cells: [[2, 0, 0, 'x']] }, 90, false));
  assert.deepStrictEqual(r2.cells, [[0, 2, 0, 'x']]);
});

test('motifCells: / and \\ swap under a single turn or flip, not under a half turn', () => {
  const m = { w: 2, h: 2, cells: [[0, 0, 0, '/']] };
  assert.strictEqual(T.motifCells(m, 0, true).cells[0][3], '\\');
  assert.strictEqual(T.motifCells(m, 90, false).cells[0][3], '\\');
  assert.strictEqual(T.motifCells(m, 270, false).cells[0][3], '\\');
  assert.strictEqual(T.motifCells(m, 180, false).cells[0][3], '/');
  assert.strictEqual(T.motifCells(m, 90, true).cells[0][3], '/');
  assert.strictEqual(T.motifCells({ w: 1, h: 1, cells: [[0, 0, 0]] }, 0, false).cells[0][3], 'x');
});

test('motifCells: backstitch corners turn with the box', () => {
  const m = { w: 3, h: 2, cells: [], back: [[0, 0, 3, 0, 1]] };   // along the top edge
  const r = plain(T.motifCells(m, 90, false));
  assert.deepStrictEqual(r.back, [[2, 0, 2, 3, 1]]);              // now down the right edge of a 2 x 3 box
  const f = plain(T.motifCells(m, 0, true));
  assert.deepStrictEqual(f.back, [[3, 0, 0, 0, 1]]);
  assert.deepStrictEqual(plain(T.motifCells({ w: 1, h: 1, cells: [] }, 0, false).back), []);
});

test('symComplete: mirrors, four-way and eight-way, unique cells', () => {
  assert.deepStrictEqual(sortCells(T.symComplete([[0, 0, 0, 'x']], [5, 5], 'four')), sortCells([[0, 0, 0, 'x'], [4, 0, 0, 'x'], [0, 4, 0, 'x'], [4, 4, 0, 'x']]));
  assert.strictEqual(T.symComplete([[1, 0, 0, 'x']], [5, 5], 'eight').length, 8);
  assert.strictEqual(T.symComplete([[1, 1, 0, 'x']], [5, 5], 'eight').length, 4);       // on the diagonal
  assert.strictEqual(T.symComplete([[2, 2, 0, 'x']], [5, 5], 'eight').length, 1);       // the centre
  const mx = T.symComplete([[2, 1, 0, 'x'], [0, 1, 0, 'x']], [5, 5], 'mirrorX');
  assert.strictEqual(mx.filter(c => c[0] === 2).length, 1);                              // centre column once
  assert.strictEqual(mx.length, 3);                                                       // columns 0, 2, 4 on row 1
  assert.deepStrictEqual(sortCells(T.symComplete([[0, 0, 0, 'x']], [4, 4], 'mirrorY')), sortCells([[0, 0, 0, 'x'], [0, 3, 0, 'x']]));
  assert.deepStrictEqual(plain(T.symComplete([[0, 0, 0, 'x']], [4, 4], 'none')), [[0, 0, 0, 'x']]);
});

test('symComplete: half stitches mirror to the other slant, once per axis', () => {
  const r = T.symComplete([[0, 0, 0, '/']], [3, 3], 'four');
  const at = (i, j) => r.find(c => c[0] === i && c[1] === j)[3];
  assert.strictEqual(at(0, 0), '/'); assert.strictEqual(at(2, 0), '\\');
  assert.strictEqual(at(0, 2), '\\'); assert.strictEqual(at(2, 2), '/');
});

test('symWedge: the part you draw in', () => {
  assert.strictEqual(T.symWedge(4, 4, [5, 5], 'none'), true);
  assert.strictEqual(T.symWedge(2, 4, [5, 5], 'mirrorX'), true);   // centre column belongs to it
  assert.strictEqual(T.symWedge(3, 0, [5, 5], 'mirrorX'), false);
  assert.strictEqual(T.symWedge(0, 3, [5, 5], 'mirrorY'), false);
  assert.strictEqual(T.symWedge(1, 2, [5, 5], 'four'), true);
  assert.strictEqual(T.symWedge(3, 2, [5, 5], 'four'), false);
  assert.strictEqual(T.symWedge(1, 0, [5, 5], 'eight'), true);
  assert.strictEqual(T.symWedge(0, 1, [5, 5], 'eight'), false);    // below the diagonal
  assert.strictEqual(T.symWedge(1, 1, [5, 5], 'eight'), true);
  // every cell of an n x n square is the image of some wedge cell
  for (const sym of ['mirrorX', 'mirrorY', 'four', 'eight']) {
    const wedge = []; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) if (T.symWedge(i, j, [7, 7], sym)) wedge.push([i, j, 0, 'x']);
    assert.strictEqual(T.symComplete(wedge, [7, 7], sym).length, 49, sym);
  }
});

test('cleanMotif: defaults, drops cells outside the box, keeps reviewed', () => {
  const c = plain(T.cleanMotif({ w: 3, h: 3, cells: [[5, 5, 0], [1, 1, 2], [-1, 0, 0]], reviewed: true }));
  assert.deepStrictEqual(c.cells, [[1, 1, 2, 'x']]);
  assert.deepStrictEqual(c.repeat, [4, 4, 0]);
  assert.strictEqual(c.sym, 'none');
  assert.strictEqual(c.reviewed, true);
  assert.deepStrictEqual(plain(T.cleanMotif({ w: 2, h: 2, cells: [], repeat: [5, 6, 2], sym: 'four' })).repeat, [5, 6, 2]);
  assert.strictEqual(T.cleanMotif({ w: 0, h: 3 }), null);
  assert.strictEqual(T.cleanMotif(null), null);
  assert.strictEqual(T.cleanMotif({ w: 2, h: 2, cells: [[0, 0, 0, 'q']] }).cells[0][3], 'x');
});
