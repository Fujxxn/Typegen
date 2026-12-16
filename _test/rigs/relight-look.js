#!/usr/bin/env node
/* Relight on a real photo, for looking at: the iPhone Portrait fixture (its own depth map) relit several ways, one sheet
   of four per picture, saved to passes/relight/. Runs the rig scene relight-look in headless Edge.
     node _test/rigs/relight-look.js                         sheets a and b of the whole photo
     node _test/rigs/relight-look.js --crop 0.3,0.2,0.3,0.3  the same lights on that part of the photo (x, y, w, h as shares)
     node _test/rigs/relight-look.js --root <dir> --tag old  another copy of the app (an older commit), files named ...-old.png */
'use strict';
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const here = path.resolve(__dirname, '..', '..'), root = path.resolve(opt('root') || here), tag = opt('tag') || 'new', crop = opt('crop');
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const outDir = path.join(here, 'passes', 'relight');
fs.mkdirSync(outDir, { recursive: true });
for (const look of (opt('look') || 'a,b').split(',')) {
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress&ui=relight-look&look=' + look + (crop ? '&crop=' + crop : '');
  const run = extra => { const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgrl-')); const r = cp.spawnSync(EDGE, ['--headless=new', '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--user-data-dir=' + prof, '--virtual-time-budget=600000', '--window-size=1600,1200', ...extra, url], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 180000 }); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ } return r; };
  const m = (run(['--dump-dom']).stdout || '').match(/<pre id="regress-out"[^>]*>([\s\S]*?)<\/pre>/);
  const file = path.join(outDir, 'look-' + look + (crop ? '-crop' + (opt('name') || '') : '') + '-' + tag + '.png');
  run(['--screenshot=' + file]);
  console.log(look + ': ' + (m ? m[1].replace(/&quot;/g, '"') : 'NO OUTPUT') + '\n   ' + (fs.existsSync(file) ? file : 'MISSING'));
}
