// Material Preview look rig (gl3d.js, scene.look = 'material'): Solid next to Material Preview for a set of spheres (chrome,
// gold, brushed steel, white and red plastic, clear glass) and, given one, an FBX model from two sides.
// node _test/rigs/matpreview.js [model.fbx]   (PowerShell) -> passes/renders/matpreview.png
'use strict';
const fs = require('fs'), path = require('path'), { open } = require('../tools/live.js');
const ROOT = path.resolve(__dirname, '../..'), model = process.argv[2];
(async () => {
  const pg = await open('file:///' + ROOT.replace(/\\/g, '/') + '/index.html?regress=1', { size: '1400,900', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (let i = 0; i < 100; i++) { if (await pg.eval('!!(window.TGGL3D && window.typegen)').catch(() => false)) break; await new Promise(r => setTimeout(r, 200)); }
  const b64 = model ? fs.readFileSync(model).toString('base64') : '';
  const url = await pg.eval(`(async () => {
    const SZ = 560, c = document.createElement('canvas'), rows = ${model ? 3 : 1}; c.width = SZ * 2; c.height = SZ * rows;
    const g = c.getContext('2d'); g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, c.width, c.height);
    const sph = (x, y, color, metal, rough, alpha) => ({ id: 's' + x + y, type: 'sphere', name: 's', pos: [x, y, 0.5], rot: [0, 0, 0, 1], scale: [0.45, 0.45, 0.45], color, metal, rough, smooth: true, ...(alpha ? { alpha } : {}) });
    const balls = [sph(-1.1, 0, '#e8e8e8', 1, 0.08), sph(0, 0, '#e0b040', 1, 0.2), sph(1.1, 0, '#c0c0c0', 1, 0.4), sph(-1.1, 1.3, '#f4f4f4', 0, 0.3), sph(0, 1.3, '#c02020', 0, 0.5), sph(1.1, 1.3, '#101010', 0, 0.05, 0.25)];
    const cam0 = { target: [0, 0.6, 0.5], rot: TGCam3D.create().rot, dist: 5.2, ortho: false, lens: 50 };
    const put = (i, row, sc, cam, label) => { const r = TGGL3D.render(sc, cam, SZ, SZ, { scale: 1 }); g.drawImage(r, i * SZ, row * SZ); g.fillStyle = '#ccc'; g.font = '15px sans-serif'; g.fillText(label, i * SZ + 10, row * SZ + 22); };
    for (const [i, look] of [[0, null], [1, 'material']]) put(i, 0, { objects: balls, background: '#2a2a2a', ...(look ? { look } : {}) }, cam0, look ? 'Material Preview' : 'Solid');
    if (${!!model}) {
      const bin = Uint8Array.from(atob('${b64}'), ch => ch.charCodeAt(0));
      const r = await TGFbx.parse(bin.buffer, { name: 'm' }), objs = r.objects.map((o, k) => ({ ...o, id: 'm' + k, type: 'mesh' }));
      const bb = TGGL3D.bounds(objs), ctr = [0, 1, 2].map(k => (bb[0][k] + bb[1][k]) / 2), size = Math.max(...[0, 1, 2].map(k => bb[1][k] - bb[0][k]));
      [0, 2.4].forEach((turn, row) => {
        const cam = { target: ctr, rot: TGCam3D.math.qUnit(TGCam3D.math.qMul(TGCam3D.create().rot, TGCam3D.math.qAxis([0, 0, 1], turn))), dist: size * 2.2, ortho: false, lens: 50 };
        for (const [i, look] of [[0, null], [1, 'material']]) put(i, row + 1, { objects: objs, background: '#2a2a2a', ...(look ? { look } : {}) }, cam, (look ? 'Material Preview' : 'Solid') + ' — model');
      });
    }
    return c.toDataURL('image/png');
  })()`);
  const out = path.join(ROOT, 'passes/renders/matpreview.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log(out);
  await pg.close();
})().catch(e => { console.error(e); process.exit(1); });
