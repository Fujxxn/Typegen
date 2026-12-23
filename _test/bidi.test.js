// Text direction (bidi.js) against the Unicode rules: node --test _test/bidi.test.js
// The levels are those of UAX 9 (Unicode's own BidiCharacterTest notation), worked out by hand from the rule named; the
// whole algorithm was also compared with bidi-js (which passes Unicode's full test file) on two million random strings.
const test = require('node:test'), assert = require('node:assert');
const B = require('../bidi.js');
const lv = (t, base = null) => Array.from(B.lineLevels(B.levels(t, base))).join('');
const vis = (t, base = null) => B.visual(t, base);

test('P2, P3: the first strong letter gives the direction, not those in an isolate', () => {
  assert.equal(B.baseOf('abc שלום'), 0);
  assert.equal(B.baseOf('12 (שלום) abc'), 1);
  assert.equal(B.baseOf('\u2067שלום\u2069 abc'), 0);
  assert.equal(B.baseOf('12 34!'), null);
});
test('Hebrew with Latin: the Latin stands left of the Hebrew', () => {
  assert.equal(lv('שלום abc'), '11111222');
  assert.equal(vis('שלום abc'), 'abc םולש');
  assert.equal(lv('abc שלום'), '00001111');
  assert.equal(vis('שלום abc', 0), 'םולש abc');
});
test('W2, W7: digits after Arabic are Arabic numbers, after Latin they are part of it', () => {
  assert.equal(lv('عدد 123'), '1111222');
  assert.equal(lv('abc 123'), '0000000');
  assert.equal(lv('abc 123 שלום'), '000000001111');
  assert.equal(vis('עלה 12.5% היום'), 'םויה 12.5% הלע');
});
test('W4-W6: signs between and beside numbers', () => {
  assert.equal(lv('א 1,234', 1), '1122222');
  assert.equal(lv('א 1, 2', 1), '112112');
  assert.equal(lv('ב $5', 1), '1122');
  assert.equal(lv('ب 1+2', 1), '11212');      // (after Arabic the digits are AN: + does not join them)
  assert.equal(lv('ב 1+2', 1), '11222');
});
test('N0: brackets go with what they hold', () => {
  assert.equal(lv('שלום (abc) טוב', 1), '11111122211111');
  assert.equal(lv('a (ב) c', 0), '0001000');
  assert.equal(lv('a ב(c)', 1), '211121');
  assert.equal(vis('שלום (abc)'), '(abc) םולש');
});
test('N1, N2: spaces and signs between', () => {
  assert.equal(lv('א! ב', 0), '1111');
  assert.equal(lv('א! b', 0), '1000');
  assert.equal(lv('אב?', 1), '111');
  assert.equal(vis('אב?', 1), '?בא');
});
test('L1: spaces at the end of a line stand at the paragraph\'s level', () => {
  assert.equal(lv('שלום  ', 0), '111100');
  assert.equal(lv('abc  ', 1), '22211');
  const P = B.levels('אב cd ef', 1);
  assert.equal(Array.from(B.lineLevels(P, 3, 6)).join(''), '221');
});
test('X1-X8: marks, overrides, isolates', () => {
  assert.equal(B.visual('\u202eabc\u202c'), '\u202ecba\u202c');
  assert.equal(lv('a\u2067ב 1\u2069c', 0), '0011200');
  assert.equal(lv('\u202bab\u202c', 0).slice(1, 3), '22');
  assert.equal(lv('א\u200e!', 1), '121');
});
test('L2: numbers inside right-to-left inside left-to-right', () => {
  assert.deepEqual(B.visualRuns(B.levels('car אב 123 גד end', 0).levels).map(r => [r.a, r.b]), [[0, 4], [10, 13], [7, 10], [4, 7], [13, 17]]);
});
test('marks stay with their letter when a line is reversed', () => {
  assert.equal(vis('שָׁלוֹם'), Array.from('םוֹלשָׁ').join(''));
});
test('text that only reads left to right is left as it is', () => {
  for (const t of ['Hello (you) 12.5%', 'Ærø ñ ü', '漢字 かな', '']) { assert.equal(B.has(t), false); assert.equal(B.visual(t), t); }
});
test('which letters join', () => {
  const w = 'مرحبا';                    // meem-reh | hah-beh-alef
  assert.deepEqual([1, 2, 3, 4].map(i => B.joinsAt(w, i)), [true, false, true, true]);
  assert.equal(B.joinsAt('بَب', 1) && B.joinsAt('بَب', 2), true);      // (a mark over the join)
  assert.equal(B.joinsAt('ب ب', 1) || B.joinsAt('ب ب', 2), false);
  assert.equal(B.joinsAt('שלום', 2) || B.joinsAt('ab', 1), false);
  assert.equal(B.hasJoined('abc سلام'), true);
  assert.equal(B.hasJoined('שלום 12'), false);
});
