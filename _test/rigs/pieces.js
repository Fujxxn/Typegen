// The 3D pieces look rig: a piece built only from drawn strokes and the new modifiers, as a user would make it. A crescent
// outline saved as a brush shape (app-brushshape.js), ~40 strokes drawn with it round a centre (each a piece: Volume By
// stroke, app-pieces.js), Randomize, Array 3D round the centre, a Simple Deform twist (app-mods3d.js), Render with Polished
// metal in Strip lights (app-rendermod.js). Exported with every sample through the app's own PNG export. Writes
// passes/pieces/pieces.png (and pieces-flat.png: the same without Render). Compare by eye with the chrome references.
// Run: node _test/rigs/pieces.js [--size 1080] [--n 40] [--seed 3]
const path = require('path'), fs = require('fs'), live = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : +process.argv[i + 1]; };
const SIZE = arg('size', 1080), N = arg('n', 40), SEED = arg('seed', 3), OUT = path.join(root, 'passes', 'pieces');
(async () => {
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress';
  const p = await live.open(url, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], size: '1400,1000' });
  // (ready, then ready again 3 s later: the watcher may reload the page once after a ?v= change)
  for (let ok = 0, i = 0; i < 200 && ok < 2; i++) { await live.sleep(ok ? 3000 : 200); try { ok = (await p.eval('!!(window.typegen && window.typegen.openProject)', 2000)) ? ok + 1 : 0; } catch (e) { ok = 0; } }
  const shots = await p.eval(`(async () => {
    const T = window.typegen, wait = ms => new Promise(r => setTimeout(r, ms));
    // a crescent pointed at both ends: its long side along x, 0..1
    const top = [], bot = [];
    for (let i = 0; i <= 24; i++) { const x = i / 24; top.push([x, -0.5 * Math.sin(Math.PI * x)]); bot.push([1 - x, -0.12 * Math.sin(Math.PI * (1 - x))]); }
    // strokes round a centre, each a gentle curve outward, turned by the golden angle
    const strokes = [];
    for (let i = 0; i < ${N}; i++) {
      const a = i * 2.39996, r0 = 3 + (i % 7) * 1.1, len = 7 + (i % 5) * 1.6, bend = 0.35 + (i % 3) * 0.12, pts = [];
      for (let k = 0; k <= 8; k++) { const t = k / 8, r = r0 + len * t, b = a + bend * t; pts.push(+(Math.cos(b) * r).toFixed(3), +(Math.sin(b) * r).toFixed(3)); }
      strokes.push({ w: 2.2, pts, s: 1, seed: i + 1 });
    }
    await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'pieces', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'K', bg: '#000000', world: TGRender.WORLDS.dark, layers: [
      { id: 'K', kind: 'ink', name: 'Blades', visible: true, locked: false, opacity: 1, color: '#c8ccd4', cells: [], strokes: [], paths: [] }] } }));
    await wait(200);
    const b = bsMakeBrush({ name: 'Crescent', rings: [top.concat(bot)] }), K = T.design.layers[0];
    K.strokes = strokes.map(st => ({ ...st, brush: b.id, id: freshStrokeId() }));
    K.fx = { element: [], layer: [], stack: [
      { type: 'volume', on: true, v: { ...volCardClean({ depth: 4, bevel: 1.2, round: 4, tilt: 18, turn: -14, persp: 35 }), pieces: 'stroke' } },
      { type: 'random3d', on: true, v: TGDeform3D.clean('random3d', { seed: ${SEED}, z: 160, tilt: 35, turn: 40, spin: 8, size: 25 }) },
      { type: 'array3d', on: true, v: TGDeform3D.clean('array3d', { count: 2, rot: [0, 0, 180], offset: [0, 0, -40] }) },
      { type: 'deform3d', on: true, v: TGDeform3D.clean('deform3d', { deform_method: 'twist', angle: 50 }) },
      { type: 'render', on: true, v: rmClean({ surface: 'chrome' }) }] };
    T.font.design.render = TGRender.cleanRender({ look: 'punchy', bloom: { on: true, intensity: 0.05 } });
    designCache.delete(K); fxRev++;
    const settle = async () => { for (let i = 0; i < 600; i++) { T.refresh(); await wait(40); const st = rvState(); if (st.done && st.n > 0 && !st.want) break; } };
    await settle();
    const png = scale => { const c = designPNG(scale); return c ? c.toDataURL('image/png') : ''; };
    const b0 = designBox(), scale = ${SIZE} / (Math.max(b0[2] - b0[0], b0[3] - b0[1]) * Z100) * 0.8;
    rvExportBegin(); const ren = png(scale); rvExportEnd();
    K.fx.stack[4].on = false; fxRev++; T.refresh(); await wait(100);
    const flat = png(scale);
    return { ren, flat, pieces: pcLastOf('K') ? pcLastOf('K').out.length : 0 };
  })()`, 900000);
  fs.mkdirSync(OUT, { recursive: true });
  for (const [k, f] of [['ren', 'pieces.png'], ['flat', 'pieces-flat.png']]) if (shots[k]) { fs.writeFileSync(path.join(OUT, f), Buffer.from(shots[k].split(',')[1], 'base64')); console.log('wrote', path.join(OUT, f)); }
  console.log('pieces after the modifiers:', shots.pieces);
  setTimeout(() => process.exit(0), 300); p.close();
})().catch(e => { console.error(e); process.exit(1); });
