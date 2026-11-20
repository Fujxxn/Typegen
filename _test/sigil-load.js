// Loads the brush engine (a browser script that sets window.TGBrush) in Node, for the unit tests.
const fs = require('fs'), path = require('path'), vm = require('vm');
const win = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'brushes.js'), 'utf8'), { window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array }, { filename: 'brushes.js' });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
module.exports = win.TGBrush({ clamp, circleContour: () => [], roundStroke: () => [], polyArea: () => 0, smoothLoop: p => p });
