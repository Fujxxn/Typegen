// TGPsd (psd.js): reading PSD files. node --test _test/psd.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const TGPsd = require('../psd.js');
const make = require('./tools/make-psd.js');
const { desc, rgb, cat, u8, u16, i16, u32, f64, f32, str, uni, i32, u64, pascal } = make;

const open = spec => TGPsd.open(TGPsd.source(make(spec)));
const px = (x, y) => [x * 20 & 255, y * 25 & 255, (x + y) * 9 & 255, 255 - x * 3];
const near = (a, b, tol, msg) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol), msg + ': ' + a + ' / ' + b);

test('the document: size, depth, mode, resolution, guides, light', async () => {
  const d = await open({ w: 40, h: 30, ppi: 300, guides: [['x', 12.5], ['y', 7]], light: [30, 60], layers: [{ name: 'A', l: 1, t: 2, w: 4, h: 3, px }] });
  assert.deepStrictEqual([d.w, d.h, d.depth, d.mode, d.psb, d.ppi, d.hasComposite], [40, 30, 8, 'RGB', false, 300, true]);
  assert.deepStrictEqual(d.guides, [{ axis: 'x', at: 12.5 }, { axis: 'y', at: 7 }]);
  assert.deepStrictEqual(d.light, { angle: 30, altitude: 60 });
});

test('a layer: name, place, blend, opacity, fill, clip, hidden, locks, label', async () => {
  const d = await open({ w: 40, h: 30, layers: [{ name: 'Été شكل', l: -3, t: 2, w: 8, h: 5, px, blend: 'mul ', opacity: 128, fill: 64, clip: true, hidden: true, protect: 5, label: 3 }, { name: 'B', l: 0, t: 0, w: 2, h: 2, px }] });
  const [a, b] = d.layers;
  assert.deepStrictEqual([a.name, a.l, a.t, a.r, a.b, a.blend, a.opacity, a.fill, a.clip, a.visible, a.label], ['Été شكل', -3, 2, 5, 7, 'mul ', 128, 64, true, false, 3]);
  assert.deepStrictEqual([a.locked.transparency, a.locked.pixels, a.locked.position], [true, false, true]);
  assert.deepStrictEqual([b.name, b.blend, b.opacity, b.fill, b.clip, b.visible], ['B', 'norm', 255, 255, false, true]);
});

for (const depth of [8, 16, 32]) for (const mode of [3, 4, 1]) for (const comp of [0, 1, 2, 3]) for (const psb of [false, true]) {
  if (depth === 32 && mode === 4) continue;      // (no such files)
  test(`pixels: ${depth}-bit, mode ${mode}, compression ${comp}${psb ? ', PSB' : ''}`, async () => {
    const d = await open({ w: 20, h: 16, depth, mode, psb, layers: [{ name: 'A', l: 2, t: 1, w: 11, h: 7, comp, px }] });
    assert.strictEqual(d.layers.length, 1);
    const p = await d.pixels(d.layers[0]);
    assert.deepStrictEqual([p.l, p.t, p.w, p.h, p.rgba.length], [2, 1, 11, 7, 11 * 7 * 4]);
    for (const [x, y] of [[0, 0], [10, 0], [5, 3], [10, 6]]) {
      const [r, g, b, a] = px(x, y), got = [...p.rgba.subarray((y * 11 + x) * 4, (y * 11 + x) * 4 + 4)];
      const want = mode === 1 ? Array(3).fill(Math.round(0.299 * r + 0.587 * g + 0.114 * b)) : [r, g, b];
      near(got, [...want, a], depth === 32 ? 2 : 1, `at ${x},${y}`);
    }
  });
}

test('groups nest, bottom first; closing records are not layers of the tree', async () => {
  const L = (name, o) => ({ name, l: 0, t: 0, w: 2, h: 2, px, ...o });
  const d = await open({ w: 10, h: 10, layers: [L('bottom'), { name: '</1>', start: true }, L('in 1'), { name: '</2>', start: true }, L('in 2', { clip: true }), { name: 'Group 2', group: { blend: 'norm', open: false } }, { name: 'Group 1', group: {}, opacity: 100, hidden: true }, L('top')] });
  const names = t => t.map(n => (n.children ? [n.layer.name, names(n.children)] : n.layer.name));
  assert.deepStrictEqual(names(d.tree), ['bottom', ['Group 1', ['in 1', ['Group 2', ['in 2']]]], 'top']);
  const g1 = d.tree[1].layer, g2 = d.tree[1].children[1].layer;
  assert.deepStrictEqual([g1.groupBlend, g1.opacity, g1.visible, g2.groupBlend, g2.section], ['pass', 100, false, 'norm', 2]);
});

test('a group left open, and a closing record too many, do not lose layers', async () => {
  const L = name => ({ name, l: 0, t: 0, w: 2, h: 2, px });
  const d = await open({ w: 10, h: 10, layers: [{ name: '</1>', start: true }, L('a'), L('b')] });
  assert.deepStrictEqual(d.tree.map(n => n.layer.name), ['a', 'b']);
  const e = await open({ w: 10, h: 10, layers: [L('a'), { name: 'G', group: {} }, L('b')] });
  assert.ok(e.tree.some(n => n.layer.name === 'a') && e.tree.some(n => n.layer.name === 'b'));
});

test('masks: pixels, the value outside, off, density and feather', async () => {
  const M = { l: 3, t: 4, w: 5, h: 2, px: (x, y) => x * 50 + y, outside: 255, off: true, density: 128, feather: 2.5 };
  const d = await open({ w: 20, h: 20, layers: [{ name: 'A', l: 0, t: 0, w: 8, h: 8, px, mask: M }, { name: 'B', l: 0, t: 0, w: 2, h: 2, px, mask: { l: 0, t: 0, w: 0, h: 0, px: () => 0, outside: 0 } }] });
  const a = d.layers[0].mask, m = await d.maskPixels(d.layers[0]);
  assert.deepStrictEqual([a.outside, a.off, a.density, a.feather], [255, true, 128, 2.5]);
  assert.deepStrictEqual([m.l, m.t, m.w, m.h, [...m.data]], [3, 4, 5, 2, [0, 50, 100, 150, 200, 1, 51, 101, 151, 201]]);
  const n = await d.maskPixels(d.layers[1]);
  assert.deepStrictEqual([n.w, n.h, n.outside], [0, 0, 0]);
});

test('a painted mask beside a vector mask: the two together, or the painted one; a big one made smaller', async () => {
  const M = { l: 0, t: 0, w: 4, h: 2, px: () => 7, outside: 0, real: { l: 1, t: 1, w: 2, h: 2, px: () => 9, outside: 255 } };
  const d = await open({ w: 20, h: 20, layers: [{ name: 'A', l: 0, t: 0, w: 8, h: 8, px, mask: M }, { name: 'B', l: 0, t: 0, w: 2, h: 2, px, mask: { l: 2, t: 2, w: 8, h: 6, px: () => 50, outside: 0 } }] });
  const a = await d.maskPixels(d.layers[0]), b = await d.maskPixels(d.layers[0], { painted: true }), c = await d.maskPixels(d.layers[1], { max: 12 });
  assert.deepStrictEqual([a.w, a.h, a.outside, a.data[0]], [4, 2, 0, 7]);
  assert.deepStrictEqual([b.l, b.t, b.w, b.h, b.outside, b.data[0]], [1, 1, 2, 2, 255, 9]);
  assert.deepStrictEqual([c.w, c.h, c.dw, c.dh, c.data.length, c.data[0]], [4, 3, 8, 6, 12, 50]);
});

test('layers with no pixels, of one pixel, outside the canvas', async () => {
  const d = await open({ w: 10, h: 10, layers: [{ name: 'none' }, { name: 'one', l: 4, t: 5, w: 1, h: 1, px: () => [9, 8, 7, 255] }, { name: 'out', l: -50, t: -50, w: 3, h: 3, px }] });
  assert.strictEqual(await d.pixels(d.layers[0]), null);
  assert.deepStrictEqual([...(await d.pixels(d.layers[1])).rgba], [9, 8, 7, 255]);
  assert.strictEqual((await d.pixels(d.layers[2])).l, -50);
});

for (const [psb, comp, depth] of [[false, 1, 8], [true, 1, 16], [false, 0, 16], [true, 0, 8]]) test(`the merged picture, made smaller on white (${depth}-bit, ${comp ? 'RLE' : 'raw'}${psb ? ', PSB' : ''})`, async () => {
  const d = await open({ w: 64, h: 32, psb, depth, compositeComp: comp, compositeAlpha: true, composite: (x, y) => (x < 32 ? [200, 100, 50, 255] : [255, 255, 255, 0]), layers: [{ name: 'A', l: 0, t: 0, w: 1, h: 1, px }] });
  const c = await d.composite(16);
  assert.deepStrictEqual([c.w, c.h], [16, 8]);
  near([...c.rgba.subarray(0, 4)], [200, 100, 50, 255], 1, 'left');
  near([...c.rgba.subarray(15 * 4, 16 * 4)], [255, 255, 255, 255], 1, 'right is white');
});

test('descriptors: every kind of value', async () => {
  const b = desc({ $class: 'test', num: 1.5, 'Nm  ': 'Héllo', yes: true, pct: { $unit: ['#Prc', 40] }, BlnM: { $enum: ['BlnM', 'multiply'] }, n: { $long: -3 }, list: [1, 'two', { $class: 'a', x: 2 }], raw: Buffer.from([1, 2, 3]), col: rgb(1, 2, 3) });
  const { value: v, end } = TGPsd.descriptor(new Uint8Array(b));
  assert.strictEqual(end, b.length);
  assert.deepStrictEqual([v.$class, v.num, v['Nm  '], v.yes, v.pct, v.BlnM, v.n, v.list[2].x, [...v.raw], v.col['Grn ']], ['test', 1.5, 'Héllo', true, { unit: '#Prc', value: 40 }, { enum: 'multiply', type: 'BlnM' }, -3, 2, [1, 2, 3], 2]);
});

test('descriptors: cut short, nested too deep, a count too large', () => {
  const b = new Uint8Array(desc({ a: 1, b: 'two', c: [1, 2, 3] }));
  for (let i = 1; i < b.length; i += 3) assert.throws(() => TGPsd.descriptor(b.subarray(0, i)), /PSD/);
  let deep = { x: 1 }; for (let i = 0; i < 300; i++) deep = { x: deep };
  assert.throws(() => TGPsd.descriptor(new Uint8Array(desc(deep))), /PSD/);
  const bad = Buffer.from(desc({ a: [1] })); bad.writeUInt32BE(0x7fffffff, bad.indexOf('VlLs') + 4);
  assert.throws(() => TGPsd.descriptor(new Uint8Array(bad)), /PSD/);
});

test('text engine data: names, numbers, lists, strings with escapes', () => {
  const s = Buffer.concat([str('\n\n<<\n\t/EngineDict\n\t<<\n\t\t/Editor\n\t\t<<\n\t\t\t/Text ('), Buffer.from([0xfe, 0xff, 0, 0x41, 0, 0x5c, 0x28, 0, 0x5c, 0x5c, 0x06, 0x34, 0, 0x0d]), str(')\n\t\t>>\n\t\t/N -1.5\n\t\t/F .25\n\t\t/B true\n\t\t/L [ 1 2 << /X 3 >> ]\n\t\t/E [ ]\n\t>>\n>>')]);
  const e = TGPsd.engineData(new Uint8Array(s));
  assert.strictEqual(e.EngineDict.Editor.Text, 'A(\\ش\r');
  assert.deepStrictEqual([e.EngineDict.N, e.EngineDict.F, e.EngineDict.B, e.EngineDict.L, e.EngineDict.E], [-1.5, 0.25, true, [1, 2, { X: 3 }], []]);
  assert.throws(() => TGPsd.engineData(new Uint8Array(str('<< /A [ 1 2'))), /PSD/);
});

test('paths: subpaths, operations, closed or open, places in px', () => {
  const k = (x, y) => [[x - 1, y], [x, y], [x + 1, y]];
  const b = make.pathTag([{ op: 1, pts: [k(10, 20), k(30, 20), k(30, 40)] }, { op: 2, pts: [k(12, 22), k(14, 22), k(14, 30)] }, { op: 3, closed: false, pts: [k(0, 0), k(5, 5)] }], 100, 50, 4);
  const p = TGPsd.path(new Uint8Array(b), 100, 50);
  assert.deepStrictEqual([p.disabled, p.invert, p.subpaths.length], [true, false, 3]);
  assert.deepStrictEqual(p.subpaths.map(s => [s.op, s.closed, s.pts.length]), [['add', true, 3], ['subtract', true, 3], ['intersect', false, 2]]);
  near(p.subpaths[0].pts[1].map(v => Math.round(v * 100) / 100), [29, 20, 30, 20, 31, 20], 0.01, 'a knot');
});

/* ----- what tags hold ----- */
const tagged = async (tags, o = {}) => { const d = await open({ w: 100, h: 50, layers: [{ name: 'A', l: 0, t: 0, w: 2, h: 2, px, tags, ...o }], ...o.doc }); return [d, d.layers[0]]; };

test('layer styles', async () => {
  const fx = cat(u32(0), u32(16), desc({ 'Scl ': { $unit: ['#Prc', 100] }, masterFXSwitch: true, DrSh: { $class: 'DrSh', enab: true, present: true, 'Md  ': { $enum: ['BlnM', 'Mltp'] }, 'Clr ': rgb(10, 20, 30), Opct: { $unit: ['#Prc', 60] }, uglg: true, lagl: { $unit: ['#Ang', 90] }, Dstn: { $unit: ['#Pxl', 12] }, Ckmt: { $unit: ['#Pxl', 25] }, blur: { $unit: ['#Pxl', 8] } } }));
  const [d, l] = await tagged({ lfx2: fx });
  const e = await d.read(l, 'fx');
  assert.strictEqual(e.on, true);
  assert.deepStrictEqual([e.list[0].key, e.list[0].on, e.list[0].v.Dstn.value], ['DrSh', true, 12]);
});

test('adjustments', async () => {
  const lev = cat(u16(2), u16(10), u16(240), u16(5), u16(250), u16(120), Array.from({ length: 28 }, () => [u16(0), u16(255), u16(0), u16(255), u16(100)]));
  const curv = cat(u8(0), u16(1), u32(0b11), u16(3), [[0, 0], [140, 128], [255, 255]].map(([o, i]) => [u16(o), u16(i)]), u16(2), [[20, 0], [255, 255]].map(([o, i]) => [u16(o), u16(i)]));
  const hue = cat(u16(2), u8(0), u8(0), i16(0), i16(25), i16(0), i16(-30), i16(40), i16(-5), Array.from({ length: 6 }, (_, i) => [i16(0), i16(0), i16(0), i16(0), i16(i === 2 ? 9 : 0), i16(0), i16(0)]));
  for (const [tags, want] of [
    [{ levl: lev }, { type: 'levels', ch: [{ inBlack: 10, inWhite: 240, outBlack: 5, outWhite: 250, gamma: 1.2 }] }],
    [{ curv }, { type: 'curves', ch: [[[0, 0], [128, 140], [255, 255]], [[0, 20], [255, 255]]] }],
    [{ hue2: hue }, { type: 'hue', colorize: false, hue: -30, saturation: 40, lightness: -5, ranges: true }],
    [{ nvrt: Buffer.alloc(0) }, { type: 'invert' }], [{ post: cat(u16(6), u16(0)) }, { type: 'posterize', levels: 6 }], [{ 'thrs': cat(u16(99), u16(0)) }, { type: 'threshold', level: 99 }],
    [{ brit: cat(u16(20), i16(-10), u16(127), u8(0), u8(0)) }, { type: 'brightness', brightness: 20, contrast: -10, legacy: true }],
    [{ brit: cat(u16(0), i16(0), u16(127), u8(0), u8(0)), CgEd: cat(u32(16), desc({ Brgh: { $long: 33 }, Cntr: { $long: -12 }, useLegacy: false })) }, { type: 'brightness', brightness: 33, contrast: -12, legacy: false }],
  ]) {
    const [d, l] = await tagged(tags), a = await d.read(l, 'adjust');
    for (const k of Object.keys(want)) {
      const got = k === 'ch' ? a.ch.slice(0, want.ch.length) : a[k];
      assert.deepStrictEqual(got, want[k], Object.keys(tags)[0] + '.' + k);
    }
  }
});

test('fills, strokes, artboards, smart objects, text', async () => {
  const [d, l] = await tagged({ SoCo: cat(u32(16), desc({ 'Clr ': rgb(255, 128, 0) })),
    vstk: cat(u32(16), desc({ $class: 'strokeStyle', strokeEnabled: true, fillEnabled: false, strokeStyleLineWidth: { $unit: ['#Pxl', 4] }, strokeStyleLineAlignment: { $enum: ['strokeStyleLineAlignment', 'strokeStyleAlignInside'] }, strokeStyleContent: { $class: 'solidColorLayer', 'Clr ': rgb(1, 2, 3) }, strokeStyleLineDashSet: [{ $unit: ['#Nne', 2] }, { $unit: ['#Nne', 1] }] })),
    vmsk: make.pathTag([{ pts: [[[0, 0], [0, 0], [0, 0]], [[9, 0], [9, 0], [9, 0]], [[9, 9], [9, 9], [9, 9]]] }], 100, 50),
    artb: cat(u32(16), desc({ artboardRect: { $class: 'classFloatRect', 'Top ': 1, Left: 2, Btom: 31, Rght: 42 }, 'Clr ': rgb(9, 9, 9), artboardBackgroundType: { $long: 1 } })),
    SoLd: cat(str('soLD'), u32(4), u32(16), desc({ Idnt: 'uuid-1', Trnf: [0, 0, 10, 0, 10, 20, 0, 20], 'Sz  ': { $class: 'Pnt ', Wdth: 5, Hght: 10 } })) },
  { doc: { globals: { lnk2: (b => cat(u64(b.length), b))(cat(str('liFD'), u32(2), pascal('uuid-1', 1), uni('art.png\0'), str('png '), str('8BIM'), u64(5), u8(0), str('hello'))) } } });
  assert.deepStrictEqual((await d.read(l, 'fill')), { kind: 'solid', color: [255, 128, 0] });
  const st = await d.read(l, 'stroke');
  assert.deepStrictEqual([st.on, st.fill, st.width, st.align, st.paint, st.dash], [true, false, 4, 'inside', { kind: 'solid', color: [1, 2, 3] }, [2, 1]]);
  assert.strictEqual((await d.read(l, 'path')).subpaths[0].pts.length, 3);
  assert.deepStrictEqual((await d.read(l, 'artboard')), { x: 2, y: 1, w: 40, h: 30, background: 'white', color: [9, 9, 9] });
  const so = await d.read(l, 'smart');
  assert.deepStrictEqual([so.id, so.quad, so.w, so.h], ['uuid-1', [0, 0, 10, 0, 10, 20, 0, 20], 5, 10]);
  const ln = d.links.get('uuid-1');
  assert.deepStrictEqual([ln.name, ln.type, ln.size, Buffer.from(await d.linkBytes('uuid-1')).toString()], ['art.png', 'png ', 5, 'hello']);

  const eng = cat(str('<< /EngineDict << /Editor << /Text ('), Buffer.from([0xfe, 0xff]), Buffer.from('Hi you\r', 'utf16le').swap16(), str(') >> /ParagraphRun << /RunArray [ << /ParagraphSheet << /Properties << /Justification 2 >> >> >> ] /RunLengthArray [ 7 ] >> /StyleRun << /RunArray [ << /StyleSheet << /StyleSheetData << /Font 1 /FontSize 24.0 /Tracking 50 /FillColor << /Type 1 /Values [ 1.0 .5 .25 0.0 ] >> >> >> >> << /StyleSheet << /StyleSheetData << /Font 0 /FontSize 12.0 /FontCaps 2 >> >> >> ] /RunLengthArray [ 3 4 ] >> >> /ResourceDict << /FontSet [ << /Name ('), Buffer.from([0xfe, 0xff]), Buffer.from('Arial-Bold', 'utf16le').swap16(), str(') >> << /Name ('), Buffer.from([0xfe, 0xff]), Buffer.from('Inter-Regular', 'utf16le').swap16(), str(') >> ] >> >>'));
  const ty = cat(u16(1), [2, 0, 0, 2, 30, 40].map(f64), u16(50), u32(16), desc({ 'Txt ': 'Hi you\r', EngineData: eng }), u16(1), u32(16), desc({ warpStyle: { $enum: ['warpStyle', 'warpNone'] } }), [0, 0, 0, 0].map(f32));
  const [dt, lt] = await tagged({ TySh: ty }), t = await dt.read(lt, 'text');
  assert.deepStrictEqual([t.text, t.m, t.warp, t.box, t.runs.length], ['Hi you', [2, 0, 0, 2, 30, 40], null, null, 2]);
  assert.deepStrictEqual([t.runs[0].from, t.runs[0].to, t.runs[0].font, t.runs[0].size, t.runs[0].tracking, t.runs[0].color], [0, 3, 'Inter-Regular', 24, 50, [128, 64, 0]]);
  assert.deepStrictEqual([t.runs[1].font, t.runs[1].caps, t.paragraphs[0].align], ['Arial-Bold', 'all', 'center']);
});

/* ----- files that are not well ----- */
test('not a PSD', async () => {
  await assert.rejects(() => TGPsd.open(TGPsd.source(Buffer.from('\x89PNG....................'))), /not a Photoshop/);
  await assert.rejects(() => TGPsd.open(TGPsd.source(Buffer.alloc(0))), /not a Photoshop/);
});
test('cut short anywhere: an error with words, never a hang or a crash', async () => {
  const b = make({ w: 30, h: 20, layers: [{ name: '</g>', start: true }, { name: 'A', l: 0, t: 0, w: 20, h: 12, px, mask: { l: 0, t: 0, w: 4, h: 4, px: () => 9, outside: 0 } }, { name: 'G', group: {} }] });
  let opened = 0;
  for (let i = 4; i < b.length; i += Math.ceil(b.length / 40)) {
    try { const d = await TGPsd.open(TGPsd.source(b.subarray(0, i))); opened++; for (const l of d.layers) { await d.pixels(l).catch(e => assert.match(e.message, /PSD/)); await d.maskPixels(l).catch(e => assert.match(e.message, /PSD/)); } await d.composite(8).catch(e => assert.match(e.message, /PSD/)); }
    catch (e) { assert.match(e.message, /PSD|Photoshop/, i + ': ' + e.stack); }
  }
  assert.ok(opened < 40);
});
test('counts and sizes larger than the file are refused before anything is made', async () => {
  const b = make({ w: 30, h: 20, layers: [{ name: 'A', l: 0, t: 0, w: 4, h: 4, px }] });
  for (const [find, at] of [[b.indexOf('8BPS'), 14], [b.indexOf('8BPS'), 18]]) { const c = Buffer.from(b); c.writeUInt32BE(0x7fffffff, find + at); await assert.rejects(() => TGPsd.open(TGPsd.source(c)), /PSD/); }
  const c = Buffer.from(b), rec = c.indexOf('8BIMnorm') - 4 * 6 - 2 - 16; c.writeInt32BE(0x6fffffff, rec + 8);
  const d = await TGPsd.open(TGPsd.source(c)).catch(e => { assert.match(e.message, /PSD/); return null; });
  if (d) await assert.rejects(() => d.pixels(d.layers[0]), /PSD/);
});

/* ----- colour ----- */
function matrixProfile(gamma, cols, name = 'Test RGB') {
  const s15 = v => i32(Math.round(v * 65536)), tags = { desc: cat(str('desc'), u32(0), u32(name.length + 1), str(name + '\0')), rXYZ: cat(str('XYZ '), u32(0), cols[0].map(s15)), gXYZ: cat(str('XYZ '), u32(0), cols[1].map(s15)), bXYZ: cat(str('XYZ '), u32(0), cols[2].map(s15)), rTRC: cat(str('curv'), u32(0), u32(1), u16(Math.round(gamma * 256)), u16(0)) };
  tags.gTRC = tags.bTRC = tags.rTRC;
  return icc('RGB ', 'XYZ ', tags);
}
function icc(space, pcs, tags) {
  const keys = Object.keys(tags); let at = 128 + 4 + keys.length * 12; const table = [], body = [];
  for (const k of keys) { const b = make.pad(tags[k], 4); table.push(cat(str(k), u32(at), u32(b.length))); body.push(b); at += b.length; }
  const head = Buffer.alloc(128); head.writeUInt32BE(at, 0); head.write('prtr', 12, 'latin1'); head.write(space, 16, 'latin1'); head.write(pcs, 20, 'latin1'); head.write('acsp', 36, 'latin1'); head.writeUInt32BE(0x02000000, 8);
  return cat(head, u32(keys.length), table, body);
}
const SRGB = [[0.4360747, 0.2225045, 0.0139322], [0.3850649, 0.7168786, 0.0971045], [0.1430804, 0.0606169, 0.7141733]];
test('an RGB profile: sRGB primaries with gamma 2.2 stay near, a wide one is brought in', async () => {
  const one = async icc2 => { const d = await open({ w: 4, h: 4, icc: icc2, layers: [{ name: 'A', l: 0, t: 0, w: 1, h: 1, px: () => [60, 140, 220, 255] }] }); return [...(await d.pixels(d.layers[0])).rgba].slice(0, 3); };
  near(await one(matrixProfile(2.2, SRGB)), [60, 140, 220], 4, 'sRGB primaries');
  const wide = await one(matrixProfile(2.2, [[0.6097559, 0.3111242, 0.0194811], [0.2052401, 0.6256560, 0.0608902], [0.1492240, 0.0632197, 0.7448387]]));      // (Adobe RGB)
  assert.ok(wide[0] < 40 && Math.abs(wide[1] - 141) < 5, 'Adobe RGB: ' + wide);
});
test('a CMYK profile: its table is used (ink from paper to black)', async () => {
  // A2B0 as lut8: 4 in, 3 out, a 2-point grid; Lab: white without ink, darker with each
  const grid = []; for (let i = 0; i < 16; i++) { const ink = [i >> 3 & 1, i >> 2 & 1, i >> 1 & 1, i & 1], L = Math.max(0, 255 - ink[3] * 255 - (ink[0] + ink[1] + ink[2]) * 60); grid.push(L, 128, 128); }
  const ident = n => Buffer.from(Array.from({ length: 256 * n }, (_, i) => i % 256));
  const lut = cat(str('mft1'), u32(0), u8(4), u8(3), u8(2), u8(0), [1, 0, 0, 0, 1, 0, 0, 0, 1].map(v => i32(v * 65536)), ident(4), Buffer.from(grid), ident(3));
  const p = icc('CMYK', 'Lab ', { A2B0: lut });
  const d = await open({ w: 4, h: 4, mode: 4, icc: p, layers: [{ name: 'A', l: 0, t: 0, w: 1, h: 1, px: () => [255, 255, 255, 255] }, { name: 'B', l: 0, t: 0, w: 1, h: 1, px: () => [0, 0, 0, 255] }] });
  const a = [...(await d.pixels(d.layers[0])).rgba], b = [...(await d.pixels(d.layers[1])).rgba];
  near(a.slice(0, 3), [255, 255, 255], 3, 'no ink is white');
  assert.ok(b[0] > 40 && b[0] < 110 && Math.abs(b[0] - b[1]) < 4, 'three inks, no black: a dark grey from the table, not the plain formula: ' + b);
});
test('a broken profile is left out, with a note', async () => {
  const d = await open({ w: 4, h: 4, icc: Buffer.from('not a profile at all, but long enough to look like something'.repeat(4)), layers: [{ name: 'A', l: 0, t: 0, w: 1, h: 1, px: () => [10, 20, 30, 255] }] });
  assert.deepStrictEqual([...(await d.pixels(d.layers[0])).rgba], [10, 20, 30, 255]);
  assert.ok(d.notes.some(n => /profile/.test(n)), String(d.notes));
});
