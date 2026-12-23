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

/* ---------------- compose ---------------- */
const pts = (...c) => c.flatMap(p => [p[0] + 0.5, p[1] + 0.5]);       // cell centres, w = 1
const stroke = (cells, tz) => ({ pts: pts(...cells), w: 1, tz });
const SQ10 = [0.2, 0.2, 9.8, 0.2, 9.8, 9.8, 0.2, 9.8];                // a 10 x 10 cell square, w = 1
const fillOf = (m, repeat) => ({ pts: SQ10, w: 1, tz: { op: 'fill', m: Object.assign({ w: 2, h: 2, cells: [[0, 0, 0, 'x'], [1, 1, 0, 'x']] }, repeat ? { repeat } : {}) } });
const cellList = r => [...r.cells].map(([k, v]) => [k, v.t, v.s, v.from]);

test('compose: stitch walks the cells between its points; one point is one cell', () => {
  const r = T.compose([stroke([[0, 0], [3, 0]], { op: 'stitch', thread: 1 })], 1);
  assert.deepStrictEqual([...r.cells.keys()].sort(), ['0,0', '1,0', '2,0', '3,0']);
  assert.deepStrictEqual(plain(r.cells.get('2,0')), { t: 1, s: 'x', from: 0 });
  const one = T.compose([stroke([[4, 5]], { op: 'stitch' })], 1);
  assert.deepStrictEqual([...one.cells.keys()], ['4,5']);
});

test('compose: erase clears; a later stitch over an earlier one changes its thread', () => {
  let r = T.compose([stroke([[0, 0], [3, 0]], { op: 'stitch', thread: 0 }), stroke([[1, 0], [2, 0]], { op: 'erase' })], 1);
  assert.deepStrictEqual([...r.cells.keys()].sort(), ['0,0', '3,0']);
  r = T.compose([stroke([[0, 0], [3, 0]], { op: 'stitch', thread: 0 }), stroke([[2, 0]], { op: 'stitch', thread: 2 })], 1);
  assert.deepStrictEqual(plain(r.cells.get('2,0')), { t: 2, s: 'x', from: 1 });
  assert.strictEqual(r.cells.get('1,0').t, 0);
});

test('compose: a bad thread index in a motif becomes 0', () => {
  const m = { w: 1, h: 1, cells: [[0, 0, 0, 'x']] };
  m.cells[0][2] = -3;
  const r = T.compose([stroke([[2, 2]], { op: 'place', m, thread: null })], 1);
  assert.strictEqual(r.cells.get('2,2').t, 0);
});

test('compose: place puts the motif centre on the last point, turned, with its threads mapped', () => {
  const m = { w: 3, h: 1, cells: [[0, 0, 0, 'x'], [1, 0, 1, 'x'], [2, 0, 1, 'x']] };
  const r = T.compose([stroke([[9, 9], [5, 5]], { op: 'place', m, rot: 90, thread: { 0: 4, 1: 7 } })], 1);
  // turned 90: 1 wide, 3 tall, centre cell (0,1) = point (5,5) -> origin (5,4)
  assert.deepStrictEqual(cellList(r), [['5,4', 4, 'x', 0], ['5,5', 7, 'x', 0], ['5,6', 7, 'x', 0]]);
});

test('compose: fill tiles whole copies inside the polygon at its step', () => {
  const r = T.compose([fillOf(null, [3, 3, 0]), ], 1);
  assert.strictEqual(r.fills.length, 1);
  const f = r.fills[0];
  assert.deepStrictEqual(plain(f.origin), [0, 0]);
  assert.deepStrictEqual(plain(f.step), [3, 3, 0]);
  for (const c of f.copies) { assert.strictEqual(c.at[0] % 3, 0); assert.strictEqual(c.at[1] % 3, 0); }
  for (const k of r.cells.keys()) { const [i, j] = k.split(',').map(Number); assert.ok(i >= 0 && i < 10 && j >= 0 && j < 10, k); }
  assert.ok(r.cells.has('0,0') && r.cells.has('1,1') && !r.cells.has('1,0'));
  assert.deepStrictEqual(plain(f.copies.find(c => c.at.join() === '9,9').keys), ['9,9']);        // the edge copy keeps only its inside cell
  assert.ok(f.copies.length >= 9);
  const keys = new Set(f.copies.flatMap(c => c.keys));
  assert.deepStrictEqual([...keys].sort(), [...r.cells.keys()].sort());
});

test('compose: tz.at moves a fill\'s lattice by whole cells, the polygon and edits stay', () => {
  const a = T.compose([fillOf(null, [3, 3, 0])], 1), st = fillOf(null, [3, 3, 0]);
  st.tz.at = [1, 2];
  const b = T.compose([st], 1);
  assert.deepStrictEqual(plain(b.fills[0].origin), [1, 2]);
  for (const c of b.fills[0].copies) { assert.strictEqual(((c.at[0] - 1) % 3 + 3) % 3, 0); assert.strictEqual(((c.at[1] - 2) % 3 + 3) % 3, 0); }
  assert.notDeepStrictEqual([...a.cells.keys()].sort(), [...b.cells.keys()].sort());
  for (const k of b.cells.keys()) { const [i, j] = k.split(',').map(Number); assert.ok(i >= 0 && i < 10 && j >= 0 && j < 10, k); }
});

test('compose: a place inside a fill snaps to its nearest copy and clears the copies within one cell', () => {
  const m = { w: 1, h: 1, cells: [[0, 0, 1, 'x']] };
  const fill = fillOf(null, [3, 3, 0]);
  const before = T.compose([fill], 1).fills[0].copies.length;
  const r = T.compose([fill, stroke([[4, 4]], { op: 'place', m })], 1);   // a 1x1 motif centred on 4,4; copy at 3,3 has centre 4,4
  const f = r.fills[0];
  assert.deepStrictEqual(plain(r.cells.get('4,4')), { t: 1, s: 'x', from: 1 });
  assert.ok(f.copies.length < before);
  for (const c of f.copies) for (const k of c.keys) {
    const [i, j] = k.split(',').map(Number);
    assert.ok(Math.max(Math.abs(i - 4), Math.abs(j - 4)) > 1, 'copy near the placed motif was kept: ' + k);
  }
  // the others stay whole
  const was = new Map(T.compose([fill], 1).fills[0].copies.map(c => [c.at.join(), c.keys.join()]));
  assert.ok(f.copies.every(c => was.get(c.at.join()) === c.keys.join()));
  assert.ok(r.cells.has('0,0') && r.cells.has('7,7'));
  // snapping: clicked at 5,4 (off the lattice) lands on the copy centred 4,4
  const s = T.compose([fill, stroke([[5, 4]], { op: 'place', m })], 1);
  assert.ok(!s.cells.has('5,4'));
  assert.strictEqual(s.cells.get('4,4').from, 1);
});

test('compose: tz.free keeps a place where it was clicked', () => {
  const m = { w: 1, h: 1, cells: [[0, 0, 1, 'x']] };
  const r = T.compose([fillOf(null, [3, 3, 0]), stroke([[5, 4]], { op: 'place', m, free: true })], 1);
  assert.strictEqual(r.cells.get('5,4').from, 1);
  assert.strictEqual(r.cells.get('4,4'), undefined);
});

test('compose: text puts its cells at the first point, then edits', () => {
  const r = T.compose([{ pts: pts([2, 3], [9, 9]), w: 1, tz: { op: 'text', cells: [[0, 0, 0, 'x'], [1, 0, 0, 'x'], [1, 1, 0, 'x']], edits: [[1, 0, 5], [0, 0, null]] } }], 1);      // (edits relative to the first point's cell, as the cells)
  assert.deepStrictEqual([...r.cells.keys()].sort(), ['3,3', '3,4']);
  assert.strictEqual(r.cells.get('3,3').t, 5);
});

test('compose: same strokes, same map, also after a JSON round trip', () => {
  const m = { w: 1, h: 1, cells: [[0, 0, 1, 'x']] };
  const strokes = [fillOf(null, [3, 3, 1]), stroke([[4, 4]], { op: 'place', m }), stroke([[0, 9], [9, 0]], { op: 'stitch', thread: 2 })];
  const a = cellList(T.compose(strokes, 1)), b = cellList(T.compose(plain(strokes), 1));
  assert.deepStrictEqual(a, b);
  assert.deepStrictEqual(plain(T.compose(strokes, 1).fills), plain(T.compose(plain(strokes), 1).fills));
});

test('compose: a 200 x 200 cell fill is quick', () => {
  const big = { pts: [0, 0, 200, 0, 200, 200, 0, 200], w: 1, tz: { op: 'fill', m: { w: 2, h: 2, cells: [[0, 0, 0, 'x'], [1, 1, 0, 'x']], repeat: [3, 3, 0] } } };
  // best of three runs, so a busy machine (check.js runs the test files side by side) doesn't fail it; ~30 ms alone
  let best = Infinity, r;
  for (let k = 0; k < 3 && best >= 150; k++) { const t0 = performance.now(); r = T.compose([big], 1); best = Math.min(best, performance.now() - t0); }
  assert.ok(best < 150, 'took ' + Math.round(best) + ' ms');
  assert.ok(r.cells.size > 5000);
});

test('inkOf: an X of two bars per cell, a half stitch one bar, clockwise contours', () => {
  const area = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[1] * b[2] - b[1] * a[2]; } return s / 2; };
  const cells = new Map([['1,2', { t: 0, s: 'x', from: 0 }], ['3,2', { t: 0, s: '/', from: 0 }]]);
  const c = plain(T.inkOf(cells, 10));
  assert.strictEqual(c.length, 3);
  for (const P of c) { assert.strictEqual(P[0][0], 'M'); assert.ok(area(P) > 0); }
  for (const P of c.slice(0, 2)) for (const g of P) assert.ok(g[1] >= 10 && g[1] <= 20 && g[2] >= 20 && g[2] <= 30);
});

test('compose: a fill turned 90 turns its rhythm too; copies share no cell; a place snaps to a copy centre', () => {
  const m = { w: 1, h: 4, cells: [[0, 0, 0, 'x'], [0, 1, 0, 'x'], [0, 2, 0, 'x'], [0, 3, 0, 'x']], repeat: [2, 5, 0] };
  const fill = { pts: [0.2, 0.2, 19.8, 0.2, 19.8, 19.8, 0.2, 19.8], w: 1, tz: { op: 'fill', m, rot: 90 } };
  const r = T.compose([fill], 1), f = r.fills[0];
  assert.deepStrictEqual(plain(f.step), [5, 2, 0]);
  const all = f.copies.flatMap(c => c.keys);
  assert.strictEqual(new Set(all).size, all.length);
  assert.strictEqual(all.length, r.cells.size);
  assert.ok(f.copies.every(c => c.keys.length === 4 || c.at[0] + 4 >= 20 || c.at[1] + 1 >= 20));
  // a 4-wide, 1-tall copy at 5,2 has its centre cell (7,2); clicking at 8,2 snaps there
  const s = T.compose([fill, stroke([[8, 2]], { op: 'place', m: { w: 1, h: 1, cells: [[0, 0, 1, 'x']] } })], 1);
  assert.strictEqual(s.cells.get('7,2').from, 1);
  assert.ok(!s.cells.has('8,2'));
  // the half-drop runs along columns when turned
  const d = T.compose([{ pts: fill.pts, w: 1, tz: { op: 'fill', m: Object.assign({}, m, { repeat: [2, 5, 1] }), rot: 90 } }], 1).fills[0];
  // (copies 5 apart across, 2 down; every other column dropped by one: columns 0, 10 on even rows, 5, 15 on odd rows)
  assert.deepStrictEqual([...new Set(d.copies.map(c => c.at[0]))].sort((a, b) => a - b), [0, 5, 10, 15]);
  for (const c of d.copies) assert.strictEqual(c.at[1] % 2, (c.at[0] / 5) % 2, 'copy at ' + c.at);
});

test('compose: a repeat smaller than the motif never makes copies share cells, and clearing keeps survivors whole', () => {
  const m = { w: 2, h: 2, cells: [[0, 0, 0, 'x'], [1, 1, 0, 'x']], repeat: [1, 1, 0] };
  const fill = { pts: SQ10, w: 1, tz: { op: 'fill', m } };
  const before = T.compose([fill], 1).fills[0];
  const all = before.copies.flatMap(c => c.keys);
  assert.strictEqual(new Set(all).size, all.length);
  const r = T.compose([fill, stroke([[5, 5]], { op: 'place', m: { w: 1, h: 1, cells: [[0, 0, 1, 'x']] } })], 1);
  const keep = new Set(r.fills[0].copies.flatMap(c => c.keys));
  for (const c of r.fills[0].copies) for (const k of c.keys) assert.strictEqual(r.cells.get(k).from, 0, 'survivor cell lost: ' + k);
  assert.strictEqual([...r.cells.values()].filter(v => v.from === 0).length, keep.size);
});

test('compose: clearing reaches a copy 1 cell away and spares one 2 cells away', () => {
  const m = { w: 1, h: 1, cells: [[0, 0, 0, 'x']] };
  const fill = { pts: [0.2, 0.2, 9.8, 0.2, 9.8, 0.8, 0.2, 0.8], w: 1, tz: { op: 'fill', m: Object.assign({ repeat: [1, 1, 0] }, m) } };
  const r = T.compose([fill, stroke([[5, 0]], { op: 'place', m: { w: 1, h: 1, cells: [[0, 0, 1, 'x']] }, free: true })], 1);
  // fill copies sit at 0..9 on row 0; the placed cell at 5,0 removes copies 4, 5, 6 and keeps 3 and 7
  const left = r.fills[0].copies.map(c => c.at[0]).sort((a, b) => a - b);
  assert.deepStrictEqual(plain(left), [0, 1, 2, 3, 7, 8, 9]);
  assert.strictEqual(r.cells.get('3,0').from, 0);
  assert.strictEqual(r.cells.get('5,0').from, 1);
});

/* ---------------- built-in motifs (tatreez-motifs.js) ---------------- */
test('built-in motifs: clean, unique ids, known cats, symmetric as claimed, unreviewed traditional', () => {
  const mctx = {};
  vm.createContext(mctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'tatreez.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '..', 'tatreez-motifs.js'), 'utf8') + '\n;this.M = TZ_MOTIFS; this.T = TGTatreez;', mctx);
  const M = plain(mctx.M), TT = mctx.T;
  assert.ok(Array.isArray(M) && M.length >= 16 && M.length <= 20, 'about 20 motifs');
  const ids = new Set();
  for (const m of M) {
    assert.match(m.id, /^tz-[a-z0-9-]+$/, m.id);
    assert.ok(!ids.has(m.id), 'duplicate id ' + m.id); ids.add(m.id);
    assert.ok(['stars', 'trees', 'birds', 'borders', 'fillers'].includes(m.cat), m.id + ' cat');
    assert.strictEqual(m.source, 'traditional', m.id);
    assert.strictEqual(m.reviewed, false, m.id);
    assert.ok(typeof m.name === 'string' && m.name.length > 0, m.id + ' name');
    assert.ok(Array.isArray(m.repeat), m.id + ' repeat');
    assert.ok(m.cells.length > 0, m.id + ' cells');
    const c = plain(TT.cleanMotif(m));
    assert.deepStrictEqual(sortCells(c.cells), sortCells(m.cells), m.id + ' cells change in cleanMotif');
    assert.deepStrictEqual(c.repeat.slice(0, 2), m.repeat.slice(0, 2), m.id + ' repeat');
    assert.strictEqual(c.sym, m.sym, m.id + ' sym');
    for (const cell of m.cells) assert.ok(cell[2] < m.threads.length, m.id + ' thread index');
    if (m.sym === 'four' || m.sym === 'eight')
      assert.deepStrictEqual(sortCells(TT.symComplete(m.cells, [m.w, m.h], m.sym)), sortCells(m.cells), m.id + ' not ' + m.sym + '-way symmetric');
    if (m.sym === 'mirrorX' || m.sym === 'mirrorY')
      assert.deepStrictEqual(sortCells(TT.symComplete(m.cells, [m.w, m.h], m.sym)), sortCells(m.cells), m.id + ' not ' + m.sym);
  }
});

test('install adds tzStitch once; the brush preset is Tatreez', () => {
  const e = { NODE_DEFS: {}, NODE_MENU: [] };
  T.install(e);
  assert.strictEqual(typeof e.NODE_DEFS.tzStitch.fn, 'function');
  assert.deepStrictEqual(plain(e.NODE_MENU), [['Draw the line', ['tzStitch']]]);
  T.install(e);
  assert.strictEqual(e.NODE_MENU[0][1].length, 1);
  assert.strictEqual(T.BRUSHES[0].id, 'tatreez');
  const r = e.NODE_DEFS.tzStitch.fn([{ pts: [[0, 0], [30, 0]] }], {}, 10, 1);
  assert.ok(r.contours.length > 0 && Array.isArray(r.blobs));
  assert.ok(JSON.stringify(r.contours).length > 100 && !/null/.test(JSON.stringify(r.contours)), 'an engine gives points as pairs: the ink is at real places');
});

// textCells: a mask (one alpha byte per pixel) laid on cols x rows cells; on above half covered, spurs and holes cleaned
const maskOf = (w, h, on) => { const data = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) data[y * w + x] = 255; return { w, h, data }; };
const cellsSet = list => plain(list).map(c => c[0] + ',' + c[1]).sort().join(' ');
test('textCells: a filled square is a solid block; half covered is off, more than half on', () => {
  assert.strictEqual(plain(T.textCells(maskOf(32, 32, () => true), 4, 4)).length, 16);
  assert.deepStrictEqual(sortCells(T.textCells(maskOf(32, 32, () => true), 4, 4)).slice(0, 2), [[0, 0], [0, 1]]);
  // the block 0..20 px: cells 0, 1 whole, cell 2 half (16..24 has 4 px) is off; 0..21: cell 2 on (5 of 8)
  assert.strictEqual(plain(T.textCells(maskOf(32, 24, (x, y) => x < 20), 4, 3)).length, 6);
  assert.strictEqual(plain(T.textCells(maskOf(32, 24, (x, y) => x < 21), 4, 3)).length, 9);
});
test('textCells: a one-cell spur is dropped, a one-pixel line never makes a cell', () => {
  // a 3 x 3 block of cells and one cell sticking out to the right of its middle row
  const spur = T.textCells(maskOf(48, 24, (x, y) => x < 24 || (x < 32 && y >= 8 && y < 16)), 6, 3);
  assert.strictEqual(cellsSet(spur), cellsSet([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]));
  // a lone cell goes too
  assert.strictEqual(plain(T.textCells(maskOf(24, 24, (x, y) => x >= 8 && x < 16 && y >= 8 && y < 16), 3, 3)).length, 0);
  const line = T.textCells(maskOf(48, 24, (x, y) => x < 24 || y === 12), 6, 3);
  assert.strictEqual(plain(line).length, 9);
});
test('textCells: a one-cell hole is filled, a bigger one is kept', () => {
  const ring = T.textCells(maskOf(24, 24, (x, y) => !(x >= 8 && x < 16 && y >= 8 && y < 16)), 3, 3);
  assert.strictEqual(plain(ring).length, 9);
  const big = T.textCells(maskOf(32, 32, (x, y) => !(x >= 8 && x < 24 && y >= 8 && y < 24)), 4, 4);
  assert.strictEqual(plain(big).length, 12);
});
test('textCells: a mask of another size is shared out evenly over the cells', () => {
  // 30 x 9 px on 10 x 3 cells: 3 px a cell
  assert.strictEqual(plain(T.textCells(maskOf(30, 9, () => true), 10, 3)).length, 30);
  assert.strictEqual(plain(T.textCells({ w: 0, h: 0, data: new Uint8ClampedArray(0) }, 0, 0)).length, 0);
});
test('textCells: the end of a one-cell line, a diagonal step and a peak on a thin top are kept (not spurs)', () => {
  const grid = rows => maskOf(rows[0].length * 8, rows.length * 8, (x, y) => rows[y >> 3][x >> 3] === '#');
  const count = rows => plain(T.textCells(grid(rows), rows[0].length, rows.length)).length;
  assert.strictEqual(count(['.#.', '.#.', '.#.', '###']), 6);          // a stem ending on top
  assert.strictEqual(count(['#..', '.#.', '..#']), 3);                 // a diagonal: no 4-neighbours, still a line
  assert.strictEqual(count(['.#.', '###', '#.#', '#.#']), 8);          // an A's peak on a top one cell thick
});

test('compose: edits move with their stroke (relative to its first point, text and fill alike)', () => {
  const at = (x, y, op) => op === 'fill'
    ? { pts: pts([x, y], [x + 6, y], [x + 6, y + 6], [x, y + 6], [x, y]), w: 1, tz: { op: 'fill', m: { w: 1, h: 1, cells: [[0, 0, 0, 'x']], repeat: [1, 1, 0] }, edits: [[2, 2, null], [9, 9, 3]] } }
    : { pts: pts([x, y]), w: 1, tz: { op: 'text', cells: [[0, 0, 0, 'x'], [1, 0, 0, 'x'], [2, 0, 0, 'x']], edits: [[1, 0, null], [1, 1, 4]] } };
  for (const op of ['text', 'fill']) {
    const a = T.compose([at(2, 3, op)], 1).cells, b = T.compose([at(7, 1, op)], 1).cells;
    const moved = [...a].map(([k, v]) => { const [i, j] = k.split(',').map(Number); return (i + 5) + ',' + (j - 2) + ':' + v.t; }).sort();
    assert.deepStrictEqual([...b].map(([k, v]) => k + ':' + v.t).sort(), moved, op);
  }
  const r = T.compose([at(2, 3, 'text')], 1).cells;
  assert.deepStrictEqual([...r.keys()].sort(), ['2,3', '3,4', '4,3']);
  assert.strictEqual(r.get('3,4').t, 4);
});

test('trimFrame: a builder frame cut to its cells, the symmetry centre kept in the middle', () => {
  // four-way in a 15 frame (centre 7): cells reach 2 from the centre -> 5 x 5, centred
  const four = T.symComplete([[5, 6, 0, 'x'], [6, 5, 1, 'x']], [15, 15], 'four');
  const a = plain(T.trimFrame(four, 15, 'four'));
  assert.deepStrictEqual([a.w, a.h, a.x0, a.y0], [5, 5, 5, 5]);
  assert.strictEqual(a.cells.length, four.length);
  assert.ok(a.cells.every(c => c[0] >= 0 && c[1] >= 0 && c[0] < a.w && c[1] < a.h));
  assert.deepStrictEqual(sortCells(a.cells.map(c => [a.w - 1 - c[0], c[1]])), sortCells(a.cells.map(c => [c[0], c[1]])));      // still mirrored about its middle
  // mirror left-right: x kept round the centre (one-sided cells widen it), y cut to the cells
  const b = plain(T.trimFrame([[4, 10, 0, 'x'], [10, 12, 0, '/']], 15, 'mirrorX'));
  assert.deepStrictEqual([b.w, b.h, b.x0, b.y0], [7, 3, 4, 10]);
  assert.deepStrictEqual(b.cells, [[0, 0, 0, 'x'], [6, 2, 0, '/']]);
  // eight-way stays square; none is the cells' extent; nothing stitched: the frame
  const c = plain(T.trimFrame([[7, 3, 0, 'x']], 15, 'eight'));
  assert.deepStrictEqual([c.w, c.h], [9, 9]);
  const d = plain(T.trimFrame([[2, 3], [5, 4]], 15, 'none'));
  assert.deepStrictEqual([d.w, d.h, d.x0, d.y0], [4, 2, 2, 3]);
  assert.deepStrictEqual(plain(T.trimFrame([], 15, 'four')), { cells: [], w: 15, h: 15, x0: 0, y0: 0 });
});
