// The 3D Render panel's Generate page: four arrays made as the page makes them (csMakeVx + csMakeScene), each rendered with
// every sample at 720 px, and the panel itself, for comparing with references/chrome/. Writes passes/generate/*.png.
// Run: node _test/rigs/generate.js [--size 720]
const path = require('path'), fs = require('fs'), live = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : +process.argv[i + 1]; };
const SIZE = arg('size', 720), OUT = path.join(root, 'passes', 'generate');
const SETS = { spiral: { pattern: 'vortex', shape: 'crescent', scheme: 'dark', bg: '#000000' }, radial: { pattern: 'ring', shape: 'crescent', scheme: 'iris', bg: '#ff5a52' },
  fan: { pattern: 'wings', shape: 'feather', scheme: 'bright', bg: '#e4e4e6' }, concentric: { pattern: 'emblem', shape: 'crescent', scheme: 'bright', bg: '#e4e4e6' } };
(async () => {
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress';
  const p = await live.open(url, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], size: '1400,900' });
  await new Promise(r => setTimeout(r, 3000));
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, m] of Object.entries(SETS)) {
    const data = await p.eval(`(() => {
      const vx = csMakeVx({ ...CS.make, ...${JSON.stringify(m)} }), sc = csMakeScene(vx);
      const cv = TGGL3D.render(sc, sc.camera, ${SIZE}, ${SIZE}, { exportFull: true }), c = document.createElement('canvas'); c.width = c.height = ${SIZE};
      const g = c.getContext('2d'); g.fillStyle = sc.background; g.fillRect(0, 0, ${SIZE}, ${SIZE}); g.drawImage(cv, 0, 0);
      return c.toDataURL('image/png');
    })()`);
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(String(data).split(',')[1], 'base64'));
    console.log('wrote', name);
  }
  await p.eval(`(async () => { setMode('design'); csOpen('make'); await new Promise(r => setTimeout(r, 6000)); return 1; })()`);
  const s = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, 'panel.png'), Buffer.from(s.result.data, 'base64'));
  console.log('wrote panel');
  setTimeout(() => process.exit(0), 300); p.close();
})().catch(e => { console.error(e); process.exit(1); });
