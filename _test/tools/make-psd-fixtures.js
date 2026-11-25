// Writes the small PSDs the UI scene psd opens: node _test/tools/make-psd-fixtures.js (into _test/regress/fixtures/psd/)
'use strict';
const fs = require('fs'), path = require('path');
const make = require('./make-psd.js');
const { desc, rgb, cat, u8, u16, u32, u64, f64, f32, str, uni, pascal } = make;
const dir = path.join(__dirname, '..', 'regress', 'fixtures', 'psd');
fs.mkdirSync(dir, { recursive: true });
const flat = (...c) => () => [...c, 255], box = (name, l, t, w, h, c, o) => ({ name, l, t, w, h, px: flat(...c), ...o });
const P = v => ({ $unit: ['#Pxl', v] }), C = v => ({ $unit: ['#Prc', v] }), A = v => ({ $unit: ['#Ang', v] }), B = v => ({ $enum: ['BlnM', v] });
const eng = cat(str('<< /EngineDict << /Editor << /Text ('), Buffer.from([0xfe, 0xff]), Buffer.from('Word\r', 'utf16le').swap16(), str(') >> /ParagraphRun << /RunArray [ << /ParagraphSheet << /Properties << /Justification 0 >> >> >> ] /RunLengthArray [ 5 ] >> /StyleRun << /RunArray [ << /StyleSheet << /StyleSheetData << /Font 0 /FontSize 30.0 /Tracking 100 /AutoLeading false /Leading 45.0 /FillColor << /Type 1 /Values [ 1.0 0.0 .5 1.0 ] >> >> >> >> ] /RunLengthArray [ 5 ] >> >> /ResourceDict << /FontSet [ << /Name ('), Buffer.from([0xfe, 0xff]), Buffer.from('TestFace-Bold', 'utf16le').swap16(), str(') >> ] >> >>'));
const ty = cat(u16(1), [1, 0, 0, 1, 10, 120].map(f64), u16(50), u32(16), desc({ 'Txt ': 'Word\r', EngineData: eng }), u16(1), u32(16), desc({ warpStyle: { $enum: ['warpStyle', 'warpNone'] } }), [0, 0, 0, 0].map(f32));
const k = (x, y) => [[x, y], [x, y], [x, y]];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const lnk = b => cat(u64(b.length), b, Buffer.alloc((4 - b.length % 4) % 4));
const spec = {
  w: 300, h: 150, ppi: 72, guides: [['x', 60], ['y', 30]], light: [90, 30], composite: () => [255, 255, 255, 255],
  globals: { lnk2: lnk(cat(str('liFD'), u32(2), pascal('uuid-1', 1), uni('art.png\0'), str('png '), str('8BIM'), u64(PNG.length), u8(0), PNG)) },
  layers: [
    box('White', 0, 0, 300, 150, [255, 255, 255]),
    { name: '</G>', start: true },
    box('Red', 0, 0, 60, 60, [255, 0, 0], { mask: { l: 0, t: 0, w: 60, h: 60, px: x => (x < 30 ? 0 : 255), outside: 255 } }),
    { name: 'Group', group: {}, opacity: 255 },
    box('Base', 100, 10, 60, 60, [0, 0, 255]), box('Clip', 130, 10, 70, 60, [0, 255, 0], { clip: true }),
    box('Mul', 100, 50, 60, 50, [255, 255, 0], { blend: 'mul ' }),
    box('Past', 280, 20, 60, 20, [255, 0, 255]),
    box('Burn', 220, 10, 20, 20, [200, 200, 200], { blend: 'lbrn' }),
    box('Shadow', 220, 50, 30, 30, [0, 128, 128], { tags: { lfx2: cat(u32(0), u32(16), desc({ 'Scl ': C(100), masterFXSwitch: true, DrSh: { enab: true, 'Md  ': B('Nrml'), 'Clr ': rgb(255, 0, 0), Opct: C(100), uglg: true, lagl: A(0), Dstn: P(12), Ckmt: P(0), blur: P(0) } })) } }),
    { name: 'Grad', tags: { GdFl: cat(u32(16), desc({ Grad: { Clrs: [{ 'Clr ': rgb(0, 0, 0), Lctn: { $long: 0 } }, { 'Clr ': rgb(255, 255, 255), Lctn: { $long: 4096 } }], Trns: [] }, Angl: A(0), Type: { $enum: ['GrdT', 'Lnr '] } })) }, mask: { l: 200, t: 110, w: 100, h: 40, px: () => 255, outside: 0 } },
    { name: 'Tri', tags: { SoCo: cat(u32(16), desc({ 'Clr ': rgb(255, 128, 0) })), vmsk: make.pathTag([{ pts: [k(170, 80), k(210, 80), k(210, 110), k(170, 110)] }, { op: 2, pts: [k(180, 90), k(190, 90), k(190, 100), k(180, 100)] }], 300, 150), vstk: cat(u32(16), desc({ strokeEnabled: true, fillEnabled: true, strokeStyleLineWidth: P(4), strokeStyleLineAlignment: { $enum: ['strokeStyleLineAlignment', 'strokeStyleAlignOutside'] }, strokeStyleContent: { $class: 'solidColorLayer', 'Clr ': rgb(0, 0, 0) } })) } },
    box('Text', 10, 95, 60, 30, [0, 128, 255], { tags: { TySh: ty } }),
    box('Smart', 80, 110, 40, 30, [90, 60, 30], { tags: { SoLd: cat(str('soLD'), u32(4), u32(16), desc({ Idnt: 'uuid-1', Trnf: [80, 110, 120, 110, 120, 140, 80, 140], 'Sz  ': { $class: 'Pnt ', Wdth: 1, Hght: 1 } })) } }),
    { name: 'Adj', tags: { nvrt: Buffer.alloc(0) }, mask: { l: 60, t: 0, w: 30, h: 20, px: () => 255, outside: 0 } },
    box('Hidden', 0, 0, 300, 150, [0, 0, 0], { hidden: true }),
  ],
};
fs.writeFileSync(path.join(dir, 'design.psd'), make(spec));
const artb = (x, y, w, h) => cat(u32(16), desc({ artboardRect: { $class: 'classFloatRect', 'Top ': y, Left: x, Btom: y + h, Rght: x + w }, 'Clr ': rgb(255, 255, 255), artboardBackgroundType: { $long: 1 } }));
fs.writeFileSync(path.join(dir, 'boards.psd'), make({ w: 200, h: 100, depth: 16, layers: [{ name: '</1>', start: true }, box('In one', 60, 10, 60, 40, [255, 0, 0]), { name: 'One', group: {}, tags: { artb: artb(0, 0, 90, 100) } }, { name: '</2>', start: true }, box('In two', 100, 10, 40, 40, [0, 0, 255]), { name: 'Two', group: {}, tags: { artb: artb(110, 0, 90, 100) } }] }));
console.log('written', fs.readdirSync(dir).map(f => f + ' ' + fs.statSync(path.join(dir, f)).size).join(', '));
