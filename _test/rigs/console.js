// Modifier console look rig: node _test/rigs/console.js [gpu|cpu]  (PowerShell; real clock, headless Edge)
// Opens the app on a design with a word, opens the console, picks, drags and pulls cards with real mouse events, and writes
// screenshots to passes/console/. cpu: WebGL off (the flat fallback).
'use strict';
const path = require('path'), fs = require('fs'), L = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'passes', 'console');
(async () => {
  const cpu = process.argv[2] === 'cpu';
  fs.mkdirSync(out, { recursive: true });
  const c = await L.open('file:///' + root.split(path.sep).join('/') + '/index.html?regress=1&thumbs=on', { size: '1500,950', args: cpu ? ['--disable-webgl', '--disable-webgl2'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await L.sleep(5000);
  const run = e => c.eval('(async () => {' + e + '})()'), shot = n => c.shot(path.join(out, (cpu ? 'cpu-' : '') + n + '.png'));
  const mouse = (type, x, y, o = {}) => c.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !o.down ? 'none' : 'left', buttons: o.down ? 1 : 0, clickCount: 1 });
  const at = sel => run(`const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];`);
  const click = async sel => { const [x, y] = await at(sel); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { down: true }); await mouse('mouseReleased', x, y); };
  const drag = async (from, to, n, stop) => { await mouse('mouseMoved', ...from); await mouse('mousePressed', ...from, { down: true }); for (let i = 1; i <= n; i++) { await mouse('mouseMoved', from[0] + (to[0] - from[0]) * i / n, from[1] + (to[1] - from[1]) * i / n, { down: true }); await L.sleep(20); } if (stop) await stop(); await mouse('mouseReleased', ...to); };
  const list = () => run("return stkOf(conLayer()).map(s => s.type + (s.on === false ? ' off' : '')).join();");
  await run(`document.documentElement.classList.remove('no-motion'); window.CERR = []; addEventListener('error', e => CERR.push(e.message + ' ' + e.filename + ':' + e.lineno));
    await typegen.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'console', brushes: typegen.font.brushes, brushVersion: 41, mode: 'design', glyphs: {}, design: { active: 'Lc1', bg: '#ffffff', layers: [
      { id: 'Lc1', kind: 'text', name: 'Poster title', visible: true, locked: false, opacity: 1, text: 'Plug', ...TEXT_DEF, x: 0, y: 0 }] } }));
    await new Promise(r => setTimeout(r, 400)); try { typegen.fitView && typegen.fitView(); } catch (e) {} selectLayer('Lc1'); typegen.renderProps(); conToggle(true);`);
  await L.sleep(800); await shot('a-empty');
  await click('.con-empty'); await L.sleep(cpu ? 800 : 6000); await shot('b-tray');
  await click('.con-tile[data-id="stroke"]'); await L.sleep(cpu ? 900 : 1800);
  for (const t of ['bevel', 'gradientOverlay', 'wave', 'dropShadow']) { await run(`document.querySelector('.con-tile[data-id="${t}"]').scrollIntoView({ block: 'center' });`); await L.sleep(300); await click(`.con-tile[data-id="${t}"]`); await L.sleep(1800); }
  console.log('plugged:', await list());
  await run("document.querySelector('.con-list').scrollTop = 0;"); await L.sleep(300);
  const tile = await at('.con-tile[data-id="outerGlow"]'); await run(`document.querySelector('.con-tile[data-id="outerGlow"]').scrollIntoView({ block: 'center' });`); await L.sleep(2500);
  const t2 = await at('.con-tile[data-id="outerGlow"]'), bay = await at('.con-bay:nth-child(2)');
  await drag(t2, [t2[0] - 40, t2[1] + 60], 14, async () => { await L.sleep(1200); await shot('c-held'); });
  await L.sleep(900); console.log('let go off the console:', await list());
  await drag(t2, bay, 20, async () => { await L.sleep(1200); await shot('d-aim'); });
  await L.sleep(2500); console.log('dragged into bay 2:', await list());
  await mouse('mouseMoved', 400, 900); await run('conTrayClose();'); await L.sleep(600); await shot('e-plugged');
  const b1 = await at('.con-card[data-i="0"]'), b4 = await at('.con-card[data-i="3"]');
  await drag(b1, b4, 20); await L.sleep(2500); console.log('first dragged to the fourth:', await list());
  await click('.con-card[data-i="1"]'); await L.sleep(700); await shot('f-settings');
  const sh = await run("return document.querySelector('.stk-pop').hidden + ' ' + document.querySelector('.stk-pop b').textContent;"); console.log('settings hidden / of:', sh);
  await click('.con-card[data-i="1"]'); await L.sleep(300); console.log('clicked again, hidden:', await run("return document.querySelector('.stk-pop').hidden;"));
  await click('.con-bay:nth-child(3) .con-led'); await L.sleep(800); console.log('third off:', await list());
  const b5 = await at('.con-card[data-i="4"]'); await drag(b5, [b5[0] - 320, b5[1] + 60], 20); await L.sleep(900); console.log('fifth pulled out:', await list());
  await mouse('mouseMoved', 400, 900); await L.sleep(800); await shot('g-end');
  await run('undo();'); await L.sleep(500); console.log('undone:', await list());
  console.log('errors:', JSON.stringify(await run('return CERR;')));
  c.close(); setTimeout(() => process.exit(0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
