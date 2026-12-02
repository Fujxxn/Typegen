// The Rendered look's review render: the chrome vortex (vortex.js, as File > New chrome vortex makes it) drawn by Typegen at
// 1080 x 1080 with every sample, framed as the Blender study (_test/rigs/chrome-vortex.py: camera 8.6 above, lens 32, turned
// 6 and -8 degrees). Writes passes/rendered/vortex-typegen.png beside passes/chrome-vortex/vortex.png (Cycles) and
// vortex-eevee.png; then: python _test/measure/tone.py. Run: node _test/rigs/rendered.js [--seed 7] [--size 1080]
const path = require('path'), fs = require('fs'), live = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : +process.argv[i + 1]; };
const SEED = arg('seed', 7), SIZE = arg('size', 1080), OUT = path.join(root, 'passes', 'rendered');
(async () => {
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress';
  const p = await live.open(url, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await new Promise(r => setTimeout(r, 2500));
  const data = await p.eval(`(() => {
    const parts = TGVortex.build({ seed: ${SEED} }), mat = { chrome: { color: '#34373f', metal: 1, rough: 0.08 }, rib: { color: '#3a3d45', metal: 1, rough: 0.05 }, neon: { color: '#000000', metal: 0, rough: 0.3, emissive: '#ff1a1a', emitStrength: 12 } };
    const d = Math.PI / 180, look = [Math.sin(-8 * d) * -Math.sin(6 * d) * -1, Math.cos(-8 * d) * Math.sin(6 * d), -Math.cos(6 * d)];
    const scene = { objects: parts.map((x, i) => ({ id: 'p' + i, type: 'mesh', pos: x.pos, rot: x.rot, scale: x.scale, mesh: x.mesh, smooth: true, ...mat[x.mat] })), background: '#000000', look: 'rendered', world: TGRender.WORLDS.dark, render: { look: 'punchy' } };
    const cam = { target: [0.6 + look[0] * 8.6 / -look[2], -1.2 + look[1] * 8.6 / -look[2], 0], rot: TGCam3D.math.qLookAlong(look, [Math.sin(-8 * d), Math.cos(-8 * d), 0]), dist: 8.6 / -look[2], ortho: false, lens: 32 };
    const cv = TGGL3D.render(scene, cam, ${SIZE}, ${SIZE}, { exportFull: true }), c = document.createElement('canvas'); c.width = c.height = ${SIZE};
    c.getContext('2d').drawImage(cv, 0, 0);
    return c.toDataURL('image/png');
  })()`);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'vortex-typegen.png');
  fs.writeFileSync(file, Buffer.from(String(data).split(',')[1], 'base64'));
  console.log('wrote', file);
  setTimeout(() => process.exit(0), 300); p.close();
})().catch(e => { console.error(e); process.exit(1); });
