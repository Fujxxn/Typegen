// Vesper Veil review render: opens the app (file://, ?regress) in headless Edge with projects/Vesper-Veil-Reference-Study,
// exports the design at the reference's scale (30 px a unit, 564 x 705) and writes it next to the reference as a pair.
// node _test/rigs/vesper.js [out-name] [--plain]   (--plain: Graphite Grain off) -> passes/vesper-veil/<out-name>.png + -pair.png
'use strict';
const fs = require('fs'), path = require('path');
const live = require('../tools/live.js');
const ROOT = path.join(__dirname, '..', '..');
const name = process.argv.slice(2).find(a => !a.startsWith('--')) || 'render';
const plain = process.argv.includes('--plain');
const OUT = path.join(ROOT, 'passes', 'vesper-veil');
(async () => {
  const proj = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', 'Vesper-Veil-Reference-Study.typegen.json'), 'utf8'));
  if (plain) for (const l of proj.design.layers) if (l.fx) delete l.fx;
  const url = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?regress=1';
  const page = await live.open(url, { args: ['--allow-file-access-from-files'], size: '1400,1000' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100; i++) { await sleep(200); try { if (await page.eval('!!window.typegen')) break; } catch (e) { /* loading */ } }
  await page.eval(`localStorage.setItem(LS_KEY, ${JSON.stringify(JSON.stringify(proj))}); location.reload(); 1`);
  await sleep(1500);
  for (let i = 0; i < 100; i++) { await sleep(200); try { if (await page.eval('!!window.typegen && font.mode === "design"')) break; } catch (e) { /* loading */ } }
  const t0 = Date.now();
  let url64 = null;
  for (let k = 0; k < 4 && !url64; k++) { try { url64 = await page.eval(`(() => { const b = font.design.boards[0];
    const o = document.createElement('canvas'); o.width = Math.round(b.w * 30); o.height = Math.round(b.h * 30);
    const g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
    g.setTransform(30, 0, 0, 30, -b.x * 30, -b.y * 30); drawDesignLayers(g, true);
    return o.toDataURL('image/png') + '|' + JSON.stringify(designBox()) + '|' + o.width + 'x' + o.height; })()`); } catch (e) { if (k === 3) throw e; await sleep(1500); } }      // (the page may still be booting)
  const [data, box, size] = url64.split('|');
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name + '.png');
  fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
  console.log('wrote', file, size, box, (Date.now() - t0) + ' ms');
  // beside the reference, for review
  require('child_process').execFileSync('python', ['-c', `
from PIL import Image
a = Image.open(r'${path.join(ROOT, 'references', 'vesper', 'vesper-veil-ref.png')}').convert('RGB')
b = Image.open(r'${file}').convert('RGB').resize(a.size)
o = Image.new('RGB', (a.width * 2 + 10, a.height), 'white'); o.paste(a, (0, 0)); o.paste(b, (a.width + 10, 0))
o.save(r'${file.replace(/\.png$/, '-pair.png')}')`]);
  await page.close();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
