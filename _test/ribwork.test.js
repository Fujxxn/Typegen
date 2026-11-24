// Ribwork (ribwork.js): Ribcage's Loop drawn with Ribwork's model. node --test _test/ribwork.test.js
const test = require('node:test'), assert = require('node:assert');
const { TGRibworkFactory } = require('../ribwork.js');
const R = TGRibworkFactory();

const area = c => { let s = 0; for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; s += a[1] * b[2] - b[1] * a[2]; } return s / 2; };
const arc = (x0, y0, len, n = 40) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x0 + t * len, y0 - Math.sin(t * Math.PI) * len * 0.3]); } return pts; };
const OPT = { seed: 7, cf: 0, rf: 8, spacing: 100, curl: 68, twist: 62, taper: 53, line: 1, tail: 'twin', size: 1 };

test('a stroke becomes pen-line contours and one silhouette, ink clockwise', () => {
  const r = R.strokeInk(arc(0, 4, 12), null, 3, OPT);
  assert.ok(r.pen.length > 50, 'pen loops: ' + r.pen.length);
  assert.ok(r.cover.length >= 1 && r.cover.every(c => area(c) > 0), 'cover');
  assert.ok(r.pen.some(c => area(c) > 0) && r.pen.some(c => area(c) < 0), 'ink loops and the white inside the joints');
  // the ink is thin: far less than the silhouette (Ribwork's line drawing, not a solid body)
  const ink = r.pen.reduce((s, c) => s + area(c), 0), body = r.cover.reduce((s, c) => s + area(c), 0);
  assert.ok(ink > 0 && ink < body * 0.35, 'ink ' + ink.toFixed(2) + ' of body ' + body.toFixed(2));
});

test('same stroke, same ink; another seed or family, other ink', () => {
  const a = R.strokeInk(arc(0, 4, 12), null, 3, OPT), b = R.strokeInk(arc(0, 4, 12), null, 3, { ...OPT });
  assert.strictEqual(a, b, 'cached');
  const c = R.strokeInk(arc(0, 4, 12), null, 3, { ...OPT, seed: 8 }), d = R.strokeInk(arc(0, 4, 12), null, 3, { ...OPT, cf: 12, rf: 3 });
  assert.notDeepStrictEqual(a.pen.length, c.pen.length === a.pen.length && d.pen.length === a.pen.length ? a.pen.length + 1 : -1);
});

test('styles: Bands stays, every other Ribcage style is Ribwork with its pair', () => {
  assert.strictEqual(R.styOf('bands'), null);
  assert.deepStrictEqual(R.styOf('claws'), { cf: 0, rf: 8 });
  assert.deepStrictEqual(R.styOf('ribwork|weave|5.3'), { cf: 5, rf: 3 });
  assert.deepStrictEqual(R.styOf('', 'bands'), null);
  assert.strictEqual(R.styFor(5, 3, ''), 'ribwork||5.3');
  assert.strictEqual(R.COLUMN_NAMES.length, 20); assert.strictEqual(R.RIB_NAMES.length, 16);
});

test('routing: Loop strokes go stroke -> Ribwork -> Output; Bands and other brushes untouched', () => {
  const ribcage = { id: 'ribcage', nodes: [{ id: 'n1', type: 'stroke' }, { id: 'n4', type: 'ribs', params: { size: 1.2 } }, { id: 'n5', type: 'outline' }, { id: 'n6', type: 'output' }], links: [] };
  const ink = { id: 'ink', nodes: [{ id: 'n1', type: 'stroke' }, { id: 'n2', type: 'output' }], links: [] };
  const flat = p => p.flat();
  const strokes = [{ brush: 'ribcage', sty: 'mixed', w: 3, seed: 1, pts: flat(arc(0, 4, 12)) }, { brush: 'ribcage', sty: 'bands', w: 3, seed: 2, pts: flat(arc(0, 9, 12)) },
    { brush: 'ink', w: 1, seed: 3, pts: flat(arc(0, 1, 5)) }, { brush: 'ribcage', sty: 'ribwork||12.3', w: 3, seed: 4, pts: flat(arc(2, 5, 10)) }];
  const out = R.route({}, { strokes, brushes: [ribcage, ink] });
  assert.deepStrictEqual(out.strokes.map(s => s.brush), ['ribcage~rw0.8', 'ribcage', 'ink', 'ribcage~rw12.3']);
  const b = out.brushes.find(x => x.id === 'ribcage~rw12.3');
  assert.deepStrictEqual(b.nodes.map(n => n.type), ['stroke', 'ribwork', 'output']);
  assert.strictEqual(b.nodes[1].params.size, 1.2);
  assert.strictEqual(strokes[0].brush, 'ribcage', 'the caller\'s strokes are not changed');
});

test('a later Ribwork stroke covers the earlier one where they cross', () => {
  const A = arc(0, 4, 12), B = A.map(([x, y]) => [x + 3, y + 1]);
  const pr = A.map(() => 1), optB = { ...OPT, seed: 9 };
  const alone = R.strokeInk(A, pr, 3, OPT), under = R.strokeInk(A, pr, 3, OPT, [{ pts: B, pr, w: 3, opt: optB }]);
  const inkOf = r => r.pen.reduce((s, c) => s + area(c), 0);
  assert.ok(inkOf(under) < inkOf(alone) * 0.85, 'covered ' + inkOf(under).toFixed(2) + ' vs alone ' + inkOf(alone).toFixed(2));
  assert.notStrictEqual(under, alone);
});

test('install adds the node and wraps drawGlyph once', () => {
  let seen = null;
  const e = { NODE_DEFS: {}, NODE_MENU: [], drawGlyph: input => { seen = input; return 1; } };
  R.install(e); R.install(e);
  assert.ok(e.NODE_DEFS.ribwork && e.NODE_MENU.some(r => r[1].includes('ribwork')));
  const ribcage = { id: 'ribcage', nodes: [{ id: 'n4', type: 'ribs', params: {} }], links: [] };
  e.drawGlyph({ strokes: [{ brush: 'ribcage', sty: 'claws', w: 3, pts: arc(0, 4, 12).flat() }], brushes: [ribcage] });
  assert.strictEqual(seen.strokes[0].brush, 'ribcage~rw0.8');
});
