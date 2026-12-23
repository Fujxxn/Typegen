const test = require('node:test'), assert = require('node:assert');
const L = require('../lettering.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test('retext keeps drawings', () => {
  const p = L.newPiece();
  L.retext(p, 'BANANA', () => 6);
  assert.equal(p.letters.length, 6);
  p.letters[1].strokes.push({ w: 1, pts: [0, 0, 1, 1] });
  const kept = p.letters[1];
  assert.deepEqual(L.retext(p, 'BANANAS', () => 6), []);
  assert.equal(p.letters.length, 7);
  assert.equal(p.letters[1], kept);
  assert.equal(p.letters[6].ch, 'S');
  const removed = L.retext(p, 'BNANAS', () => 6);
  assert.equal(removed.length, 1);
  assert.equal(removed[0], kept);
});
test('retext counts code points', () => {
  const p = L.newPiece();
  L.retext(p, 'A😀B', () => 6);
  assert.equal(p.letters.length, 3);
  assert.equal(p.letters[1].ch, '😀');
});
test('layout', () => {
  const p = L.newPiece(); p.spacing = 1;
  L.retext(p, 'AB C', () => 6);
  L.layout(p, 4);
  assert.deepEqual(p.letters.map(l => l.x), [0, 7, 19]);
  p.letters[0].kern = 2; L.layout(p, 4);
  assert.deepEqual(p.letters.map(l => l.x), [0, 9, 21]);
  p.letters[1].placed = true; p.letters[1].x = 100; L.layout(p, 4);
  assert.deepEqual(p.letters.map(l => l.x), [0, 100, 21]);
  p.letters[0].kern = 4; L.layout(p, 4);                    // (placed by hand: it goes along with the kerning before it)
  assert.deepEqual(p.letters.map(l => l.x), [0, 102, 23]);
});
test('transform round trip', () => {
  const l = L.newLetter('A', 6);
  Object.assign(l, { x: 5, y: -2, rot: 0.7, sx: 1.5, sy: -0.8 });
  L.setPivot(l, 10);
  const q = L.toPiece(l, 3, -4), b = L.toLocal(l, q[0], q[1]);
  near(b[0], 3); near(b[1], -4);
  const m = L.matrix(l);
  near(m[0] * 3 + m[2] * -4 + m[4], q[0]); near(m[1] * 3 + m[3] * -4 + m[5], q[1]);
  const id = L.newLetter('A', 6); id.x = 5; L.setPivot(id, 10);
  assert.deepEqual(L.toPiece(id, 1, 2), [6, 2]);
});
test('clampScale', () => {
  assert.equal(L.clampScale(0), 0.05);
  assert.equal(L.clampScale(-0.001), -0.05);
  assert.equal(L.clampScale(2), 2);
  assert.equal(L.clampScale(NaN), 1);
});
test('sanitizePiece', () => {
  const ss = a => (Array.isArray(a) ? a : []), ok = p => { assert.ok(Array.isArray(p.letters)); assert.equal(typeof p.text, 'string'); assert.ok(p.material.type); };
  ok(L.sanitizePiece(null, ss, ss));
  ok(L.sanitizePiece({ letters: 'x' }, ss, ss));
  const p = L.sanitizePiece({ text: 'AB', letters: [{ ch: 'AB', x: NaN }, { ch: 'B', x: 1e9, sx: 0, w: 6 }], material: { type: 'unobtainium', tint: 'red' } }, ss, ss);
  ok(p);
  assert.deepEqual(p.letters.map(l => l.ch), ['A', 'B']);      // the bad letter is dropped, then the text is honoured
  assert.equal(p.letters[1].x, 2000);
  assert.equal(p.letters[1].sx, 0.05);
  assert.equal(p.material.type, 'none');
  assert.equal(p.material.tint, '#dfe5ea');
});
