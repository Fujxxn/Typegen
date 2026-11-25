// OpenType features baked into a font (fontfeat.js), on the fonts Windows comes with: node --test _test/fontfeat.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs');
const FF = require('../fontfeat.js');
const read = f => { const b = fs.readFileSync('C:/Windows/Fonts/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const have = f => fs.existsSync('C:/Windows/Fonts/' + f);
test('tags and axes are read', { skip: !have('Gabriola.ttf') || !have('bahnschrift.ttf') }, () => {
  const t = FF.tags(read('Gabriola.ttf'));
  assert.ok(t.includes('ss07') && t.includes('liga'), t.join());
  assert.deepEqual(FF.axes(read('bahnschrift.ttf')).map(a => a.tag).sort(), ['wdth', 'wght']);
  assert.deepEqual(FF.axes(read('Gabriola.ttf')), []);
});
test('a baked font has the feature under rlig, the rest as it was, and a right checksum', { skip: !have('Gabriola.ttf') }, () => {
  const src = read('Gabriola.ttf'), out = FF.bake(src, ['ss07']);
  assert.ok(out);
  const t = FF.tags(out);
  assert.ok(t.includes('rlig') && !t.includes('ss07') && t.includes('ss06') && t.includes('liga'), t.join());
  const v = new DataView(out);
  let s = 0; for (let i = 0; i < v.byteLength; i += 4) s = s + v.getUint32(i) >>> 0;
  assert.equal(s, 0xB1B0AFBA);
});
test('nothing to do: no such feature, no GSUB', { skip: !have('Gabriola.ttf') }, () => {
  assert.equal(FF.bake(read('Gabriola.ttf'), ['zzzz']), null);
  assert.equal(FF.bake(read('Gabriola.ttf'), []), null);
  assert.deepEqual(FF.tags(new ArrayBuffer(4)), []);
});
