/* Builds the installer and the portable .exe into desktop/dist. Run: npm run dist   (inside desktop/)
   Writes live-root.json first, so the built program runs the files in this working folder (and its own packed copy when
   the folder is gone). --frozen leaves it out: the program then always runs its packed copy. */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const here = path.resolve(__dirname, '..');
const live = path.join(here, 'live-root.json');
fs.writeFileSync(live, JSON.stringify(process.argv.includes('--frozen') ? {} : { root: path.resolve(here, '..') }) + '\n');
const r = cp.spawnSync(process.execPath, [path.join(here, 'node_modules', 'electron-builder', 'cli.js'), '--win', ...process.argv.slice(2).filter(a => a !== '--frozen')], { cwd: here, stdio: 'inherit' });
process.exit(r.status == null ? 1 : r.status);
