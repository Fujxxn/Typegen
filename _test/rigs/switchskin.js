// Switcher skin look rig: node _test/rigs/switchskin.js [gpu|cpu] [step,shift,rib,wing]  (PowerShell; real clock, headless Edge)
// Opens the app with the Arcade skin on, holds Tab on the Cyber sigil, Ribcage and Wing blade brushes and writes
// screenshots to passes/switchskin/. cpu: WebGL off (the flat fallback).
'use strict';
const path = require('path'), fs = require('fs'), L = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'passes', 'switchskin');
(async () => {
  const cpu = process.argv[2] === 'cpu', todo = (process.argv[3] || 'step,shift,rib,wing').split(',');
  fs.mkdirSync(out, { recursive: true });
  const c = await L.open('file:///' + root.replace(/\\/g, '/') + '/index.html?regress=1&switchskin=on', { size: '1500,950', args: cpu ? ['--disable-webgl', '--disable-webgl2'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await L.sleep(5000);
  const run = e => c.eval('(async () => {' + e + '})()'), shot = n => c.shot(path.join(out, (cpu ? 'cpu-' : '') + n + '.png'));
  console.log(await run(`document.documentElement.classList.remove('no-motion'); await Locks.preload(typegen.font);
    window.SWERR = []; addEventListener('error', e => SWERR.push(e.message)); wingMouse = { x: 300, y: 400 };
    window.swKey = (t, k, o) => dispatchEvent(new KeyboardEvent(t, { key: k, bubbles: true, cancelable: true, ...o }));
    window.swTake = id => { typegen.ui.nib = 'brush:' + id; typegen.setTool('brush'); };
    swTake('cybersigil'); swKey('keydown', 'Tab'); return 'open ' + !!wingHud + ', webgl ' + !!swGoo.gl;`));
  await L.sleep(3500); await shot('a-style');
  if (todo.includes('step')) { await run('wingHudStep(1); wingHudStep(1);'); await L.sleep(120); await shot('b-mid'); await L.sleep(3000); await shot('b-step'); }
  if (todo.includes('shift')) { await run("swKey('keydown', 'Shift');"); await L.sleep(2500); await shot('c-variant'); await run("swKey('keyup', 'Tab');"); }
  if (todo.includes('rib')) { await run("swKey('keyup', 'Tab'); swTake(typegen.font.brushes.find(b => ribOf(b.id)).id); swKey('keydown', 'Tab'); wingHudStep(3);"); await L.sleep(4000); await shot('d-rib'); await run("swKey('keyup', 'Tab');"); }
  if (todo.includes('wing')) { await run("swKey('keyup', 'Tab'); swTake(typegen.font.brushes.find(b => BR.wingNode(b)).id); swKey('keydown', 'Tab'); wingHudStep(-1);"); await L.sleep(2500); await shot('e-wing'); await run("swKey('keydown', 'Shift');"); await L.sleep(2500); await shot('f-wing2'); }
  console.log('errors:', JSON.stringify(await run('return SWERR;')));
  c.close(); setTimeout(() => process.exit(0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
