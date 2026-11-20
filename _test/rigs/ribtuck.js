// Checks for a Ribcage stroke tucking under itself, weaving with others, and blending with what it runs alongside
// (needs _test/rigs/ribcage.js and the save server, launch config typegen-rib).
//   await import('/_test/rigs/ribtuck.js'); await ribTuckCheck('bands')   // or 'spines'; add '|weave' or '|blend' to force how strokes meet
// Saves into passes/renders: tuck-<style>-self.png (a figure eight, a loop with its tail across, a double loop),
// tuck-<style>-mix.png (two strokes crossing squarely = weave; two running alongside, overlapping = blend; a hairpin).
window.ribTuckCheck = async (sty = 'bands', seed = 21) => {
  await import('/_test/rigs/ribcage.js?b=' + Date.now());
  const arc = (cx, cy, rx, ry, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  const res = {};
  const self = [
    [arc(200, 190, 120, 110, 0.6, 6.9).concat(arc(470, 190, 120, 110, 3.6, -2.4)), 55],                                   // figure eight
    [[[90, 560], [200, 470], [330, 470], [380, 560], [320, 650], [220, 640], [190, 540], [260, 420], [380, 380]], 50],      // a loop, its tail across
    [[[430, 620], [520, 480], [640, 520], [620, 640], [520, 640], [520, 760], [640, 800], [690, 700], [600, 600], [470, 560]], 42]];   // a double loop
  res.self = await window.ribDirect({ piece: self, sty, seed, name: 'tuck-' + sty.replace('|', '-') + '-self.png' });
  const mix = [
    [[[80, 140], [300, 120], [520, 150], [680, 130]], 60], [[[380, 30], [360, 150], [390, 280]], 60],                       // square crossing: weave
    [[[80, 420], [300, 400], [520, 430], [680, 410]], 60], [[[120, 455], [320, 440], [520, 470], [650, 450]], 60],          // alongside, overlapping: blend
    [[[90, 700], [330, 680], [560, 700], [650, 760], [560, 820], [330, 800], [120, 820]], 55]];                              // hairpin: runs back along itself
  res.mix = await window.ribDirect({ piece: mix, sty, seed: seed + 9, name: 'tuck-' + sty.replace('|', '-') + '-mix.png' });
  return res;
};
