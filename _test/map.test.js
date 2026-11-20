// The code map generator (_test/tools/map.js) still understands the source: sections, symbols, registries.
const test = require('node:test');
const assert = require('node:assert');
const { build } = require('./tools/map.js');

test('code map covers the big files and the registries', () => {
  const out = build();
  for (const page of ['README.md', 'registries.md', 'brushes.md', 'app.md', 'locks.md']) assert.ok(out[page], page + ' is written');
  assert.match(out['README.md'], /### brushes\.js/);
  assert.match(out['README.md'], /node definitions: every node type/, 'NODE_DEFS landmark found');
  assert.match(out['README.md'], /Cyber sigil: styles/, 'SIGIL_STYLES landmark found');
  const nodes = out['registries.md'].match(/^\| `\w+` \| \d+ \|/gm) || [];
  assert.ok(nodes.length > 40, 'node registry lists the nodes (' + nodes.length + ')');
  assert.match(out['registries.md'], /\| `cybersigil` \| Cyber sigil \|/);
  assert.match(out['registries.md'], /\| edit \| Preferences… \| Ctrl K \|/);
  assert.match(out['brushes.md'], /- `sigilShape` :\d+/);
  assert.match(out['app-ui.md'], /- `menuItems` :\d+/);
  assert.match(out['README.md'], /### app-finish\.js/, 'every app file has its sections');
  assert.match(out['brushes.md'], /- `sigilShape` :\d+ \*\*\[\d+ lines\]\*\*/, 'big functions show their size');
  assert.match(out['registries.md'], /## Menu bar — `menuItems\(\)` in app-ui\.js/);
});
