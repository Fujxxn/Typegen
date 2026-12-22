// The browser the headless checks run in: require('../tools/browser.js') -> { EDGE, ui(scene), ROOT_ARGS }
// Windows: Microsoft Edge. Elsewhere (a cloud session, Linux, macOS): the first Chromium-based browser found. EDGE=<path> overrides both.
'use strict';
const fs = require('fs'), path = require('path');
const WIN = process.platform === 'win32', EDGE_WIN = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
function find() {
  if (process.env.EDGE) return process.env.EDGE;
  if (WIN) return EDGE_WIN;
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  const at = [...(process.env.PATH || '').split(path.delimiter).filter(Boolean).flatMap(d => names.map(n => path.join(d, n))),
    '/opt/pw-browsers/chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return at.find(f => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch (e) { return false; } }) || 'google-chrome';
}
// a headless window is smaller on Linux than on Windows (780 x 380 of page), too small for the panels: most scenes get a size.
// These four measure in screen pixels and hold only in the small one.
const SMALL = new Set(['array-transform', 'frame3d-tools', 'growth', 'volume']);
const ui = scene => (WIN || SMALL.has(scene) ? [] : ['--window-size=1280,800']);
// (Chromium does not start as root, as cloud containers run, with its sandbox on)
const ROOT_ARGS = !WIN && process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : [];
module.exports = { EDGE: find(), ui, ROOT_ARGS };
