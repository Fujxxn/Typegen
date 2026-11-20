// Checks for the Ribcage band style (needs _test/rigs/ribcage.js and the save server, launch config typegen-rib).
//   await import('/_test/rigs/ribband.js'); await ribBandCheck()
// Saves into passes/renders: band-ref.png (the reference's own centre line, as drawn: phase 0), band-seed<N>.png
// (the same line, three seeds), band-cross.png (bands crossing, later over earlier), band-short.png (short strokes).
window.ribBandCheck = async (seeds = [7, 23, 58]) => {
  await import('/_test/rigs/ribcage.js?b=' + Date.now());
  const c = await (await fetch('/training-data/ribseeds/band-centre.json?b=' + Date.now())).json(), res = {};
  res.ref = await ribDirect({ piece: [[c.pts, c.w]], sty: 'bands', set: { smooth: { amount: 0 }, pressure: { amount: 0 }, ribs: { phase: 0 } }, name: 'band-ref.png' });
  for (const sd of seeds) res['s' + sd] = await ribDirect({ piece: [[c.pts, c.w]], sty: 'bands', seed: sd, name: 'band-seed' + sd + '.png' });
  const cross = [[[[120, 300], [300, 260], [480, 330], [640, 280]], 110], [[[380, 120], [340, 300], [400, 480], [360, 700]], 110],
    [[[100, 800], [300, 760], [640, 860]], 80], [[[150, 560], [330, 640], [520, 560], [680, 620]], 60]];
  res.cross = await ribDirect({ piece: cross, sty: 'bands', seed: 31, name: 'band-cross.png' });
  const short = [[[[80, 150], [330, 110]], 70], [[[420, 90], [680, 170]], 70], [[[90, 330], [240, 300], [400, 360], [650, 320]], 60],
    [[[100, 520], [300, 600], [500, 500], [680, 560]], 45], [[[100, 760], [200, 700], [330, 780], [460, 700], [620, 800]], 90], [[[560, 880], [690, 860]], 60]];
  res.short = await ribDirect({ piece: short, sty: 'bands', seed: 5, name: 'band-short.png' });
  // a small design: a trunk, two branches growing out of it (their starts sit inside it), one band crossing it
  const design = [[[[130, 820], [260, 600], [380, 420], [470, 250], [590, 90]], 95], [[[330, 500], [470, 520], [640, 470]], 70],
    [[[420, 330], [300, 250], [150, 240]], 70], [[[110, 560], [300, 690], [520, 700], [690, 620]], 80]];
  res.design = await ribDirect({ piece: design, sty: 'bands', seed: 12, name: 'band-design.png' });
  // a weave: one long band crossing three others, which should go over, under, over
  const weave = [[[[190, 120], [170, 420], [200, 860]], 75], [[[370, 110], [350, 430], [380, 870]], 75], [[[550, 120], [530, 430], [560, 860]], 75],
    [[[70, 330], [250, 300], [460, 350], [690, 310]], 75], [[[70, 640], [250, 670], [460, 620], [690, 660]], 75]];
  res.weave = await ribDirect({ piece: weave, sty: 'bands', seed: 44, name: 'band-weave.png' });
  return res;
};
