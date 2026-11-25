// TGPsdMap (psd-map.js): a PSD as Typegen layers. node --test _test/psd-map.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const TGPsd = require('../psd.js');
const TGPsdMap = require('../psd-map.js');
const TGAdjust = require('../adjust.js');
const TGLayerFx = require('../layerfx.js');
const make = require('./tools/make-psd.js');
const { desc, rgb, cat, u16, i16, u32, u8, f64, str, uni, i32 } = make;

const px = () => [10, 20, 30, 255], L = (name, o) => ({ name, l: 30, t: 60, w: 90, h: 30, px, ...o });
async function plan(spec, o = {}) {
  const doc = await TGPsd.open(TGPsd.source(make({ w: 300, h: 150, ...spec })));
  let n = 0;
  return { doc, ...(await TGPsdMap.plan(doc, { z: 30, id: k => k + (++n), name: 'Doc', colour: TGPsd.colour, ...o })) };
}
const by = (p, n) => p.items.find(i => i.out.name === n);

test('a layer: place in units, opacity, fill, blend, clip, hidden, on its pinned artboard', async () => {
  const p = await plan({ layers: [L('A', { opacity: 51, fill: 127, blend: 'mul ', clip: true, hidden: true })], guides: [['x', 60]] });
  assert.deepStrictEqual(p.boards.map(b => [b.name, b.x, b.y, b.w, b.h]), [['Doc', 0, 0, 10, 5]]);
  const a = by(p, 'A').out;
  assert.deepStrictEqual([a.kind, a.x, a.y, a.w, a.h, a.opacity, a.fill, a.blend, a.clip, a.visible, a.board, a.pin], ['media', 1, 2, 3, 1, 0.2, 0.498, 'multiply', true, false, p.boards[0].id, true]);
  assert.strictEqual(by(p, 'A').draw, 'stored');
  assert.deepStrictEqual(p.guides, [{ axis: 'x', at: 2 }]);
});

test('blend modes: Photoshop\'s names, dodge and burn the right way round, Photoshop’s own ones too', async () => {
  const p = await plan({ layers: [['a', 'div '], ['b', 'idiv'], ['c', 'smud'], ['d', 'lbrn'], ['e', 'diss'], ['f', 'norm'], ['g', 'fdiv']].map(([n, b]) => L(n, { blend: b })) });
  assert.deepStrictEqual('abcdefg'.split('').map(n => by(p, n).out.blend), ['color-dodge', 'color-burn', 'exclusion', 'linear-burn', 'dissolve', undefined, 'divide']);
  assert.ok(!p.report.length, JSON.stringify(p.report));
});

test('masks: the painted and the vector one together; only the painted one of a shape', async () => {
  const M = { l: 0, t: 0, w: 4, h: 2, px: () => 7, outside: 0, real: { l: 1, t: 1, w: 2, h: 2, px: () => 9, outside: 255 } }, vm = Buffer.alloc(12);
  const p = await plan({ layers: [L('photo', { mask: M }), L('shape', { mask: M, tags: { vmsk: vm, SoCo: cat(u32(16), desc({ 'Clr ': rgb(1, 2, 3) })) } })] });
  assert.deepStrictEqual([by(p, 'photo').mask.painted, by(p, 'photo').mask.outside, by(p, 'shape').mask.painted, by(p, 'shape').mask.outside], [false, 0, true, 255]);
});

test('groups: nested, pass through, hidden with what is in them, masks', async () => {
  const M = { l: 0, t: 0, w: 30, h: 15, px: () => 200, outside: 0, density: 102, feather: 15 };
  const p = await plan({ layers: [{ name: '</1>', start: true }, L('in', {}), { name: '</2>', start: true }, L('deep', { hidden: true }), L('deep2'), { name: 'Two', group: { blend: 'scrn', open: false }, opacity: 128 }, { name: 'One', group: {}, hidden: true, mask: M }, L('top')] });
  const [g1, g2] = [p.groups.find(g => g.name === 'One'), p.groups.find(g => g.name === 'Two')];
  assert.deepStrictEqual([g1.blend, g1.visible, g1.parent, g2.blend, g2.parent, g2.open, g2.opacity], [undefined, false, undefined, 'screen', g1.id, false, 0.502]);
  assert.deepStrictEqual([g1.mask.outside, g1.mask.density, g1.mask.feather, g1.mask.any], [0, 0.4, 15, true]);
  assert.deepStrictEqual(['in', 'deep', 'deep2', 'top'].map(n => [by(p, n).out.group, by(p, n).out.visible, !!by(p, n).out.gHid]), [[g1.id, false, true], [g2.id, false, false], [g2.id, false, true], [undefined, true, false]]);
  assert.ok(p.groups.indexOf(g1) < p.groups.indexOf(g2));
  assert.deepStrictEqual(p.items.map(i => i.out.name), ['in', 'deep', 'deep2', 'top']);
});

test('masks: off, whole, hiding all', async () => {
  const m = o => ({ l: 0, t: 0, w: 10, h: 10, px: () => 5, outside: 255, ...o });
  const p = await plan({ layers: [L('off', { mask: m({ off: true }) }), L('none', { mask: m({ w: 0, h: 0 }) }), L('all', { mask: m({ w: 0, h: 0, outside: 0 }) }), L('plain')] });
  assert.deepStrictEqual([by(p, 'off').mask.off, by(p, 'none').mask, by(p, 'all').mask.outside, by(p, 'all').mask.any, by(p, 'plain').mask], [true, null, 0, false, null]);
});

test('styles: each kind, in units, the global light resolved, several of one', async () => {
  const e = v => ({ enab: true, present: true, ...v }), P = v => ({ $unit: ['#Pxl', v] }), C = v => ({ $unit: ['#Prc', v] }), A = v => ({ $unit: ['#Ang', v] }), B = v => ({ $enum: ['BlnM', v] });
  const sh = (d, col) => e({ 'Md  ': B('multiply'), 'Clr ': rgb(...col), Opct: C(60), uglg: true, lagl: A(10), Dstn: P(d), Ckmt: P(25), blur: P(15) });
  const fx = cat(u32(0), u32(16), desc({ 'Scl ': C(200), masterFXSwitch: true, DrSh: sh(99, [9, 9, 9]), dropShadowMulti: [sh(30, [255, 0, 0]), sh(60, [0, 255, 0])],
    FrFX: e({ Styl: { $enum: ['FStl', 'InsF'] }, PntT: { $enum: ['FrFl', 'SClr'] }, 'Md  ': B('Nrml'), Opct: C(100), 'Sz  ': P(3), 'Clr ': rgb(0, 0, 255) }),
    ebbl: e({ hglM: B('Scrn'), hglC: rgb(255, 255, 255), hglO: C(75), sdwM: B('Mltp'), sdwC: rgb(0, 0, 0), sdwO: C(50), bvlT: { $enum: ['bvlT', 'PrBL'] }, bvlS: { $enum: ['BESl', 'Embs'] }, bvlD: { $enum: ['BESs', 'In  '] }, uglg: false, lagl: A(45), Lald: A(60), srgR: C(250), blur: P(6), Sftn: P(3) }),
    GrFl: e({ 'Md  ': B('linearDodge'), Opct: C(50), Grad: { $class: 'Grdn', Clrs: [{ 'Clr ': rgb(255, 0, 0), Lctn: { $long: 0 }, Mdpn: { $long: 50 } }, { 'Clr ': rgb(0, 0, 255), Lctn: { $long: 4096 }, Mdpn: { $long: 50 } }], Trns: [] }, Angl: A(200), Type: { $enum: ['GrdT', 'Rdl '] }, 'Scl ': C(150), Rvrs: true }),
    SoFi: { ...e({ 'Md  ': B('Nrml'), Opct: C(30), 'Clr ': rgb(1, 2, 3) }), enab: false } }));
  const p = await plan({ light: [90, 45], layers: [L('A', { tags: { lfx2: fx } })] }), st = by(p, 'A').out.fx.layer, of = t => st.filter(s => s.type === t);
  assert.deepStrictEqual(of('dropShadow').map(s => [s.distance, s.color, s.angle, s.global, s.spread, s.size, s.opacity]), [[2, '#00ff00', 90, false, 0.25, 0.5, 0.6], [1, '#ff0000', 90, false, 0.25, 0.5, 0.6]]);
  assert.deepStrictEqual([of('stroke')[0].position, of('stroke')[0].size, of('stroke')[0].color], ['inside', 0.1, '#0000ff']);
  const b = of('bevel')[0];
  assert.deepStrictEqual([b.style, b.technique, b.dir, b.angle, b.altitude, b.depth, b.size, b.soften, b.shOpacity], ['emboss', 'hard', 'up', 45, 60, 2.5, 0.2, 0.1, 0.5]);
  const g = of('gradientOverlay')[0];
  assert.deepStrictEqual([g.gradient.stops, g.style, g.angle, g.scale, g.reverse, g.blend], [[[0, '#ff0000'], [1, '#0000ff']], 'radial', -160, 1.5, true, 'linear-dodge']);
  assert.strictEqual(of('colorOverlay')[0].on, false);
  assert.deepStrictEqual(TGLayerFx.clean(st).map(s => [s.type, s.size]), st.map(s => [s.type, s.size === undefined ? TGLayerFx.make(s.type).size : s.size]), 'layerfx.js keeps them as they are');
});

test('a long shadow and a wide stroke are kept (Photoshop\'s 250 px)', async () => {
  const P = v => ({ $unit: ['#Pxl', v] });
  const fx = cat(u32(0), u32(16), desc({ masterFXSwitch: true, DrSh: { enab: true, Dstn: P(250), blur: P(240), Opct: { $unit: ['#Prc', 50] } } }));
  const p = await plan({ layers: [L('A', { tags: { lfx2: fx } })] }), s = TGLayerFx.clean(by(p, 'A').out.fx.layer)[0];
  assert.ok(Math.abs(s.distance - 250 / 30) < 1e-3 && s.size === 8, JSON.stringify(s));
});

test('adjustments become Typegen\'s, with a mask of their own; those not there are kept and said', async () => {
  const p = await plan({ layers: [{ name: 'Inv', tags: { nvrt: Buffer.alloc(0) } }, { name: 'Post', tags: { post: cat(u16(6), u16(0)) }, mask: { l: 0, t: 0, w: 4, h: 4, px: () => 9, outside: 0 } }, { name: 'Lut', tags: { clrL: Buffer.alloc(8) } },
    { name: 'Hue', tags: { hue2: cat(u16(2), u8(1), u8(0), i16(200), i16(25), i16(5), i16(0), i16(0), i16(0), Buffer.alloc(84)) } }] });
  const a = n => by(p, n).out;
  assert.deepStrictEqual([a('Inv').kind, a('Inv').adjust.type, by(p, 'Inv').mask.all, a('Post').adjust.levels, by(p, 'Post').mask.outside], ['ink', 'invert', true, 6, 0]);
  assert.deepStrictEqual([a('Lut').adjust, a('Lut').visible], [undefined, false]);
  assert.deepStrictEqual([a('Hue').adjust.hue, a('Hue').adjust.colorize], [-160, true]);
  for (const n of ['Inv', 'Post', 'Hue']) assert.ok(TGAdjust.clean(a(n).adjust), n);
  assert.ok(p.report.some(r => r.layer === 'Lut' && /Color Lookup/.test(r.says)));
});

test('every adjustment psd.js reads is one TGAdjust takes, with the same numbers', () => {
  const said = [], go = a => TGAdjust.clean(TGPsdMap.adjust(a, 'RGB', t => said.push(t)));
  assert.deepStrictEqual(go({ type: 'levels', ch: [{ inBlack: 3, inWhite: 250, outBlack: 4, outWhite: 251, gamma: 1.5 }] }).ch.rgb, { inBlack: 3, gamma: 1.5, inWhite: 250, outBlack: 4, outWhite: 251 });
  assert.deepStrictEqual(go({ type: 'curves', ch: [[[0, 0], [100, 150], [255, 255]]] }).ch.rgb, [[0, 0], [100, 150], [255, 255]]);
  assert.deepStrictEqual([go({ type: 'vibrance', vibrance: 20, saturation: -5 }).vibrance, go({ type: 'exposure', exposure: 1, offset: 0.1, gamma: 2 }).gamma, go({ type: 'threshold', level: 77 }).level], [20, 2, 77]);
  const b = go({ type: 'balance', shadows: [1, 2, 3], midtones: [4, 5, 6], highlights: [7, 8, 9], preserve: false });
  assert.deepStrictEqual([b.shC, b.miM, b.hiY, b.preserveLuminosity], [1, 5, 9, false]);
  const m = go({ type: 'mixer', mono: false, rows: [[90, 5, 5, 0, 2], [0, 100, 0, 0, 0], [0, 0, 100, 0, 0], [0, 0, 0, 0, 0]] });
  assert.deepStrictEqual([m.rr, m.rg, m.rk, m.gg], [90, 5, 2, 100]);
  const s = go({ type: 'selective', relative: true, rows: Array.from({ length: 9 }, (_, i) => [i, 0, 0, -i]) });
  assert.deepStrictEqual([s.redsC, s.blacksK, s.absolute, go({ type: 'selective', relative: false, rows: Array.from({ length: 9 }, () => [0, 0, 0, 0]) }).absolute], [0, -8, false, true]);
  assert.strictEqual(go({ type: 'curves', ch: [[[0, 0], [255, 255]]] }).spline, 'natural');
  const bw = go({ type: 'blackwhite', red: 10, yellow: 20, green: 30, cyan: 40, blue: 50, magenta: 60, tint: [1, 2, 3] });
  assert.deepStrictEqual([bw.red, bw.magenta, bw.useTint, bw.tint], [10, 60, true, '#010203']);
  const k = TGPsdMap.adjust({ type: 'curves', ch: [[[0, 0], [255, 255]], [[0, 0], [100, 120], [255, 255]]] }, 'CMYK', t => said.push(t));
  assert.deepStrictEqual(k.ch.r, [[0, 0], [155, 135], [255, 255]]);
  assert.ok(said.some(t => /inks/.test(t)));
});

test('artboards: each a board at its place, its layers on it, not a group; a coloured one gets its ground', async () => {
  const artb = (x, y, w, h, type) => cat(u32(16), desc({ artboardRect: { $class: 'classFloatRect', 'Top ': y, Left: x, Btom: y + h, Rght: x + w }, 'Clr ': rgb(255, 0, 0), artboardBackgroundType: { $long: type } }));
  const p = await plan({ layers: [{ name: '</1>', start: true }, L('a'), { name: 'Board 1', group: {}, tags: { artb: artb(0, 0, 150, 150, 1) } }, { name: '</2>', start: true }, L('b'), { name: 'Board 2', group: {}, tags: { artb: artb(180, 30, 120, 90, 4) } }, L('loose')] });
  assert.deepStrictEqual(p.boards.map(b => [b.name, b.x, b.y, b.w, b.h]), [['Board 1', 0, 0, 5, 5], ['Board 2', 6, 1, 4, 3]]);
  assert.deepStrictEqual([by(p, 'a').out.board, by(p, 'b').out.board, by(p, 'loose').out.board, by(p, 'a').out.group], [p.boards[0].id, p.boards[1].id, undefined, undefined]);
  const bg = by(p, 'Artboard background').out;
  assert.deepStrictEqual([bg.kind, bg.color, bg.x, bg.w, bg.locked, bg.board], ['shape', '#ff0000', 6, 4, true, p.boards[1].id]);
  assert.strictEqual(p.groups.length, 0);
});

test('placed: one group for all of it, cut at the edge, no artboards', async () => {
  const p = await plan({ layers: [{ name: '</1>', start: true }, L('in'), { name: 'G', group: {} }, L('top')], guides: [['x', 3]] }, { place: true, ox: 100, oy: 50 });
  const root = p.groups[0];
  assert.deepStrictEqual([p.boards.length, p.guides.length, root.name, root.cut, p.groups[1].parent, by(p, 'top').out.group, by(p, 'top').out.board], [0, 0, 'Doc', [100, 50, 10, 5], root.id, root.id, undefined]);
  assert.strictEqual(by(p, 'top').out.x, 101);
});

test('fills and shapes are vector shapes, whether they store pixels or not; one whose mask is feathered, or a pattern, stays a picture', async () => {
  const k = (x, y) => [[x, y], [x, y], [x, y]], tri = make.pathTag([{ pts: [k(0, 0), k(60, 0), k(60, 60)] }], 300, 150);
  const so = cat(u32(16), desc({ 'Clr ': rgb(255, 128, 0) })), gd = cat(u32(16), desc({ Grad: { Clrs: [{ 'Clr ': rgb(0, 0, 0), Lctn: { $long: 0 } }, { 'Clr ': rgb(255, 255, 255), Lctn: { $long: 4096 } }], Trns: [] }, Angl: { $unit: ['#Ang', 0] }, Type: { $enum: ['GrdT', 'Lnr '] } }));
  const p = await plan({ layers: [{ name: 'Solid', tags: { SoCo: so } }, { name: 'Grad', tags: { GdFl: gd } }, { name: 'Tri', tags: { SoCo: so, vmsk: tri } }, L('Px', { tags: { SoCo: so, vmsk: tri } }), { name: 'Empty' }] });
  const s = by(p, 'Solid').out;
  assert.deepStrictEqual([s.kind, s.vec.t, s.color, s.x, s.w, s.h], ['vec', 'rect', '#ff8000', 0, 10, 5]);
  const g = by(p, 'Grad').out, t = by(p, 'Tri').out;
  assert.deepStrictEqual([g.kind, g.paint.kind, g.paint.from, g.paint.to, g.paint.stops.map(x => x[1]), by(p, 'Grad').draw], ['vec', 'gradient', [0, 0.5], [1, 0.5], ['#000000', '#ffffff'], null]);
  assert.deepStrictEqual([t.kind, t.vec.t, t.vec.subs[0].pts.length, [t.x, t.y, t.w, t.h].map(v => Math.round(v * 1e3) / 1e3)], ['vec', 'path', 3, [0, 0, 2, 2]]);
  assert.deepStrictEqual([by(p, 'Px').out.kind, by(p, 'Px').draw, by(p, 'Px').live, by(p, 'Empty').out.kind], ['vec', null, null, 'ink']);
});

test('text and smart objects keep their live data beside their picture', async () => {
  const ty = cat(u16(1), [1, 0, 0, 1, 30, 40].map(f64), u16(50), u32(16), desc({ 'Txt ': 'Hi\r' }), u16(1), u32(16), desc({ warpStyle: { $enum: ['warpStyle', 'warpNone'] } }), Buffer.alloc(16));
  const so = cat(str('soLD'), u32(4), u32(16), desc({ Idnt: 'u-1', Trnf: [0, 0, 1, 0, 1, 1, 0, 1] }));
  const p = await plan({ layers: [L('T', { tags: { TySh: ty } }), L('S', { tags: { SoLd: so } })] });
  assert.deepStrictEqual([by(p, 'T').live.type, by(p, 'T').live.data.text, by(p, 'S').live.type, by(p, 'S').live.data.id], ['text', 'Hi', 'smart', 'u-1']);
  assert.ok(p.report.some(r => r.layer === 'S' && /not in the document/.test(r.says)));
  JSON.stringify(p.items.map(i => i.live));
});

test('a file with no layers is its merged picture; Blend If and a background are seen', async () => {
  const p = await plan({ layers: [] });
  assert.deepStrictEqual([p.items.length, p.items[0].draw, p.items[0].out.w], [1, 'composite', 10]);
  const doc = await TGPsd.open(TGPsd.source(make({ w: 10, h: 10, layers: [L('A'), L('B')] })));
  doc.layers[1].ranges = new Uint8Array([0, 0, 255, 255, 10, 20, 255, 255]);
  doc.layers[0].channels = doc.layers[0].channels.filter(k => k.id !== -1);
  let n = 0; const q = await TGPsdMap.plan(doc, { id: k => k + (++n), colour: TGPsd.colour });
  assert.ok(q.report.some(r => r.layer === 'B' && /Blend If/.test(r.says)) && !q.report.some(r => r.layer === 'A'));
  assert.strictEqual(q.items[0].out.locked, true);
});
