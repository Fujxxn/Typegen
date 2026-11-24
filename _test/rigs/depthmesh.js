// Depth model look rig: paste / fetch into the app page opened as index.html?regress=1&vision=model from _test/savesrv.py.
// await dmRig('helmet.png', { ...settings }, 'round1-helmet') loads passes/depth/<file>, finds its depth, builds the model
// and saves a sheet (the picture, its depth, six turns, clay views, two tilted views) to passes/renders/depthmesh-<name>.png.
window.dmRig = async (file, over, name) => {
  const T = window.typegen, SZ = 480;
  for (const l of font.design.layers.filter(x => x.kind === 'media' || x.kind === 'frame3d')) font.design.layers.splice(font.design.layers.indexOf(l), 1);
  const b = await (await fetch('passes/depth/' + file)).blob();
  await T.addMediaFiles([new File([b], file, { type: b.type })], [0, 0]);
  let l;
  for (let t = 0; t < 100; t++) { await new Promise(r => setTimeout(r, 100)); l = T.design.layers.find(x => x.kind === 'media'); if (l && MEDIA.get(l.media.id)?.status === 'ready') break; }
  if (!(await detectDepth(l))) throw new Error('no depth: ' + DEPTH.get(l.media.id)?.error);
  DMESH.delete(l.media.id);
  Object.assign(dmSet(l), over || {});
  const t0 = performance.now(), mesh = dmBuild(l), ms = performance.now() - t0;
  const c = document.createElement('canvas'); c.width = SZ * 5; c.height = SZ * 3;
  const g = c.getContext('2d'); g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, c.width, c.height);
  const im = MEDIA.get(l.media.id).img, f = depthFull(l.media.id);
  const cell = (i, src, label) => { const x = (i % 5) * SZ, y = Math.floor(i / 5) * SZ, w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(SZ / w, SZ / h) * 0.94; g.drawImage(src, x + (SZ - w * k) / 2, y + (SZ - h * k) / 2, w * k, h * k); g.fillStyle = '#bbb'; g.font = '15px sans-serif'; g.fillText(label, x + 8, y + 18); };
  cell(0, im, 'source picture');
  const dc = document.createElement('canvas'); dc.width = f.w; dc.height = f.h; { const G2 = dc.getContext('2d'), id = G2.createImageData(f.w, f.h); for (let i = 0; i < f.data.length; i++) { const v = f.data[i] * 255; id.data.set([v, v, v, 255], i * 4); } G2.putImageData(id, 0, 0); }
  cell(1, dc, 'depth map');
  const shot = (deg, clay, tilt) => {
    const o = dmObject(l, mesh, [0, 0, 0], deg * Math.PI / 180);
    if (tilt) o.rot = TGCam3D.math.qUnit(TGCam3D.math.qMul(TGCam3D.math.qAxis([1, 0, 0], tilt * Math.PI / 180), o.rot));
    if (clay) { delete o.image; o.color = '#b8b4ac'; }
    const s = TGGL3D.render({ objects: [o], background: '#1e1e1e' }, dmCamera(SZ * 2, SZ * 2, mesh), SZ * 2, SZ * 2, { scale: 2 }), out = document.createElement('canvas');
    out.width = out.height = SZ * 2; out.getContext('2d').drawImage(s, 0, 0); return out;
  };
  [0, 35, 65, 90, 145, 180].forEach((a, i) => cell(2 + i, shot(a), 'turned ' + a + '°'));
  cell(8, shot(25, false, 40), 'from above'); cell(9, shot(-35, false, -30), 'from below');
  [0, 35, 65, 90, 145].forEach((a, i) => cell(10 + i, shot(a, true), 'clay ' + a + '°'));
  for (const [i, deg] of [[0, 50], [1, 90]]) {          // (two close-ups, saved apart)
    const z = document.createElement('canvas'); z.width = z.height = 1200;
    const cam = dmCamera(1200, 1200, mesh); cam.dist *= name.endsWith('helmet') ? 0.95 : 0.6; cam.target = [0, 0, name.endsWith('helmet') ? 0 : 0.15];
    z.getContext('2d').drawImage(TGGL3D.render({ objects: [dmObject(l, mesh, [0, 0, 0], deg * Math.PI / 180)], background: '#1e1e1e' }, cam, 1200, 1200, { scale: 1 }), 0, 0);
    await fetch('/save/depthmesh-' + name + '-zoom' + i + '.png', { method: 'POST', body: z.toDataURL('image/png') });
  }
  await fetch('/save/depthmesh-' + name + '.png', { method: 'POST', body: c.toDataURL('image/png') });
  return { ms: Math.round(ms), points: mesh.pos.length / 3, ...TGDepthMesh.check(mesh), set: dmSet(l) };
};
