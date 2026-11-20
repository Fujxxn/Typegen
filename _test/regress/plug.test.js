// The plug: app.js may only reach the engine through this allow-list of BR.<name>.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
// Extra names (ruling): these tidy the stroke as it is drawn; the result is stored in the stroke itself, so they are input
// tools that stay live (spec non-goal), not drawing.
const INPUT_TOOLS = 'circuitSkeleton, circuitSnap, circuitDotPitch, circuitCorners, circuitRoute, ironPlansOf, ironMulti, ironFinish, ironLayout, wingPick, wingCutFit, wingSeat, wingMulti';
const ALLOW = new Set((INPUT_TOOLS + ', ' + 'drawGlyph, paramsOf, wingNode, ironNode, circuitNode, defaultBrushes, blankBrush, sanitizeBrush, NODE_DEFS, NODE_MENU, SIGIL_STYLES, parseSigilSty, wingStyleOf, setProcessor, processorOf, clearProcessors, processed, procSlot, carveInk, snapToInk, fitToInk, inkTaken, inkDepth, traceField, fieldFromImage, ENGINE_API').split(/,\s*/));
// nodes-ui.js (the node editor) gets the same BR as app.js and follows the same allow-list: its live sample draws through
// the app (api.sampleInk -> previewInk -> drawGlyph), never with the engine's own building blocks (run, meltContours...).
// UI-only names, nodes-ui.js only, and only inside thumbLive(): node-type icons in the add-node palette, drawn with default
// params, not any brush's settings (also the fallback when a brush's own engine is missing or throws). Every thumbnail of
// a brush (node cards, palette jump rows) is drawn with the engine passed to thumbPaint, never with BR.<name> directly.
const UI_ONLY = { 'nodes-ui.js': new Set(['run', 'meltContours', 'metaContours', 'rimContours']) };
// The app is app.js plus the app-*.js files that share its scope (see the top of app.js); every one is checked.
const ROOT = path.join(__dirname, '..', '..');
const APP_FILES = fs.readdirSync(ROOT).filter(f => /^app(-[a-z]+)?\.js$/.test(f)).sort();
test('the app files are all found', () => assert.ok(APP_FILES.includes('app.js') && APP_FILES.length > 1, APP_FILES.join(', ')));
for (const file of [...APP_FILES, 'nodes-ui.js']) test(file + ' only uses allow-listed BR.<name>', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8').split(/\r?\n/), extra = UI_ONLY[file] || new Set();
  const t0 = src.findIndex(l => l.startsWith('function thumbLive(')), t1 = t0 < 0 ? -1 : src.findIndex((l, i) => i > t0 && l.startsWith('}'));
  const bad = [];
  src.forEach((ln, i) => { let m; const re = /\bBR\.([A-Za-z_]+)/g; while ((m = re.exec(ln))) if (!ALLOW.has(m[1]) && !(extra.has(m[1]) && i > t0 && i < t1)) bad.push(`${file}:${i + 1}  BR.${m[1]}`); });
  assert.strictEqual(bad.length, 0, 'non-allow-listed BR names:\n' + bad.join('\n'));
});
