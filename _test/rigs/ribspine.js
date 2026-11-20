// Checks for the Ribcage spine style (needs _test/rigs/ribcage.js and the save server, launch config typegen-rib).
//   await import('/_test/rigs/ribspine.js'); await ribSpineCheck()
// Saves into passes/renders: spine-ref.png (the reference stretch's own centre line, as drawn: phase 0),
// spine-seed<N>.png (the same line, other seeds), spine-sheet.png (strokes of several shapes, each its own seed),
// spine-cross.png (spines crossing and a branch).
window.ribSpineCheck = async (seeds = [7, 23, 58]) => {
  await import('/_test/rigs/ribcage.js?b=' + Date.now());
  const c = await (await fetch('/training-data/ribseeds/spine-centre-0.json?b=' + Date.now())).json(), res = {};
  res.ref = await ribDirect({ piece: [[c.pts, c.w]], sty: 'spines', set: { smooth: { amount: 0 }, pressure: { amount: 0 }, ribs: { phase: 0 } }, name: 'spine-ref.png' });
  for (const sd of seeds) res['s' + sd] = await ribDirect({ piece: [[c.pts, c.w]], sty: 'spines', seed: sd, name: 'spine-seed' + sd + '.png' });
  const sheet = [[[[60, 110], [250, 70], [450, 130], [680, 90]], 70], [[[60, 330], [250, 300], [450, 350], [680, 310]], 70],
    [[[120, 480], [90, 640], [180, 800], [340, 860]], 80], [[[420, 520], [560, 470], [660, 560], [640, 700], [520, 780], [420, 880]], 80]];
  res.sheet = await ribDirect({ piece: sheet, sty: 'spines', seed: 12, name: 'spine-sheet.png' });
  res.sheet2 = await ribDirect({ piece: sheet, sty: 'spines', seed: 641, name: 'spine-sheet2.png' });
  const cross = [[[[150, 820], [260, 600], [380, 420], [470, 250], [590, 90]], 85], [[[330, 500], [470, 520], [640, 470]], 60],
    [[[110, 420], [300, 560], [520, 640], [690, 600]], 70]];
  res.cross = await ribDirect({ piece: cross, sty: 'spines', seed: 5, name: 'spine-cross.png' });
  return res;
};
