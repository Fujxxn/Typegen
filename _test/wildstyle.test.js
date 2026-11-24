// TGWild (wildstyle.js): pieces are seeded, every stage is its own part, palettes and output stay in step.
// Run: node --test _test/wildstyle.test.js
const test = require('node:test'), assert = require('node:assert');
const W = require('../wildstyle.js');

const finite = polys => polys.every(p => p.every(q => Number.isFinite(q[0]) && Number.isFinite(q[1])));

test('same text and seed give the same piece; a new seed a different one', () => {
  assert.deepStrictEqual(W.build('NOSAK', { seed: 7 }), W.build('NOSAK', { seed: 7 }));
  assert.notDeepStrictEqual(W.build('NOSAK', { seed: 7 }).blades, W.build('NOSAK', { seed: 8 }).blades);
});

test('every letter and digit has a skeleton and builds clean shards', () => {
  const pc = W.build(Object.keys(W.GLYPHS).join(''), { seed: 3 });
  assert.strictEqual(pc.letters.length, Object.keys(W.GLYPHS).length);
  assert.ok(pc.blades.length > 60);
  assert.ok(finite(W.faces(pc)) && finite(pc.slabs) && finite(pc.extrude.groups.body.caps));
  assert.ok(pc.bounds.every(Number.isFinite));
});

test('turning a stage off removes only its part', () => {
  const a = W.build('WILD', { seed: 5 }), b = W.build('WILD', { seed: 5, off: ['halo', 'slabs'] });
  assert.ok(a.halo && !b.halo);
  assert.ok(!b.slabs);
  assert.deepStrictEqual(a.blades, b.blades);      // (each stage has its own seeded stream)
  assert.deepStrictEqual(a.flares, b.flares);
});

test('features are keyed, not one long stream: a letter added at the end leaves every earlier shard exactly as it was', () => {
  const a = W.build('NOSA', { seed: 9 }), b = W.build('NOSAK', { seed: 9 });
  assert.ok(b.blades.length > a.blades.length);
  assert.deepStrictEqual(b.blades.slice(0, a.blades.length).map(x => x.poly), a.blades.map(x => x.poly));
  assert.deepStrictEqual(b.letters.slice(0, 4), a.letters);
});

test('skeleton fit turns strokes toward the measured directions and keeps joints joined', () => {
  const dirs = [0, 20, 155], off = ['flares', 'slabs', 'lobes'];
  const gap = pc => { let s = 0, n = 0; for (const L of pc.letters) for (const l of L.lines) for (let i = 0; i < l.length - 1; i++) {
    const a = Math.atan2(l[i + 1][1] - l[i][1], l[i + 1][0] - l[i][0]) * 180 / Math.PI;
    s += Math.min(...dirs.map(d => Math.abs(((d - a) % 180 + 270) % 180 - 90))); n++; } return s / n; };
  const a = W.build('NOSAK', { seed: 4, off }), b = W.build('NOSAK', { seed: 4, off, skeleton: { fit: 0.6 } });
  assert.ok(gap(b) < gap(a) * 0.8, gap(a) + ' -> ' + gap(b));
  const o = W.build('O', { seed: 4, off, skeleton: { fit: 0.8 } }).letters[0].lines[0];
  assert.deepStrictEqual(o[0], o[o.length - 1]);      // (the O's loop stays closed)
});

test('a stage can be added after another', () => {
  const pipe = W.PIPELINE.slice();
  W.stage('mark', pc => { pc.mark = pc.blades.length; }, { after: 'blades' });
  try {
    assert.strictEqual(W.PIPELINE.indexOf('mark'), W.PIPELINE.indexOf('blades') + 1);
    assert.ok(W.build('AB').mark > 0);
  } finally { W.PIPELINE.splice(0, W.PIPELINE.length, ...pipe); delete W.STAGES.mark; }
});

test('block faces only on edges that face the sweep', () => {
  const pc = W.build('T', { seed: 1, off: ['flares', 'slabs'] }), d = pc.extrude.d;
  for (const s of pc.extrude.groups.body.sides) {
    const [A, B, C] = s.quad;
    assert.ok(Math.abs(C[0] - B[0] - d[0]) < 1e-9 && Math.abs(C[1] - B[1] - d[1]) < 1e-9);
  }
  assert.ok(pc.extrude.groups.body.sides.length > 0);
});

test('each palette paints; a role left out draws nothing', () => {
  const pc = W.build('NOSAK', { seed: 3 });
  for (const p of Object.keys(W.PALETTES)) assert.ok(W.paint(pc, p).length > 10, p);
  const ops = W.paint(pc, { fill: '#000' });
  assert.ok(ops.every(o => o.t === 'fill' && o.paint === '#000'));
});

test('SVG output carries every op', () => {
  const pc = W.build('AK', { seed: 2 }), ops = W.paint(pc, 'acid'), s = W.svg(ops, { bounds: pc.bounds });
  assert.match(s, /^<svg /);
  assert.match(s, /linearGradient/);
  assert.strictEqual((s.replace(/<defs>.*<\/defs>/, '').match(/<path |<ellipse /g) || []).length, ops.length);
});
