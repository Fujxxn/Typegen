// Stroke fixtures for the regression rig (rig.js). Strokes use the stored stroke format.
// Y is up-negative: the baseline is y = 0, the cap line y = -10 (font.metrics.cap).
(function () {
  const r3 = v => Math.round(v * 1000) / 1000;
  // a line from a to b with n points, bowed sideways by `bow`
  const line = (a, b, n = 9, bow = 0) => {
    const o = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), k = Math.sin(Math.PI * t) * bow, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      o.push(r3(a[0] + dx * t - dy / l * k), r3(a[1] + dy * t + dx / l * k));
    }
    return o;
  };
  const st = (pts, w, seed, extra) => Object.assign({ w, pts, s: 1, seed }, extra || {});
  // a 3-stroke letter A: two legs and a bar, with a slight bow so the strokes are not ruler-straight
  const letterA = (brush, w, extra) => [
    st(line([1, 0], [4, -9.5], 11, 0.25), w, 11, Object.assign({ brush }, extra)),
    st(line([4, -9.5], [7, 0], 11, -0.25), w, 12, Object.assign({ brush }, extra)),
    st(line([2.2, -4], [5.8, -4.2], 8, 0.15), w, 13, Object.assign({ brush }, extra)),
  ];
  const plain = (w, extra) => letterA(undefined, w, extra).map(s => { delete s.brush; return s; });
  // brushes of the default set, one 3-stroke letter each (width suits the brush)
  const DEFAULT_IDS = ['liquid', 'cybersigil', 'signscript', 'sigil', 'ironwork', 'wingblade', 'outlinesketch', 'ribcage', 'pencil', 'dotmatrix', 'thornlace', 'tatreez'];
  const BW = { liquid: 1.2, cybersigil: 0.6, signscript: 0.5, sigil: 0.3, ironwork: 0.5, wingblade: 1.0, outlinesketch: 0.8, ribcage: 1.0, pencil: 0.3, dotmatrix: 1.0, thornlace: 0.4, tatreez: 1.0 };
  const cases = [];
  // plain strokes with no brush (round / flat nib), so the non-brush path is covered too
  cases.push({ id: 'nobrush-round', strokes: plain(1.2) });
  cases.push({ id: 'nobrush-flat', strokes: plain(1.4, { nib: 'flat', a: -0.7 }) });
  for (const id of DEFAULT_IDS) cases.push({ id: 'brush-' + id, brushes: [id], strokes: letterA(id, BW[id]), coldOnly: id === 'outlinesketch' || undefined });
  // Cyber sigil styles (the style rides on the stroke: sty, or pc for Precise)
  const SIG = [['blade', {}], ['precise', { pc: 1 }], ['bramble', { sty: 'bramble|auto|0.6' }], ['spire', { sty: 'spire|auto|0.6' }], ['marble', { sty: 'marble|auto|0.6' }], ['snap', { sty: 'snap|auto|0.6' }],
    ['thorn-spike', { sty: 'thorn|spike|0.6' }], ['scroll-hook', { sty: 'scroll|hook|0.6' }], ['web-lobes', { sty: 'web|lobes|0.6' }],
    ['thorn-hook', { sty: 'thorn|hook|0.6' }], ['scroll-spiral', { sty: 'scroll|spiral|0.6' }], ['web-cells', { sty: 'web|cells|0.6' }]];
  for (const [name, ex] of SIG) cases.push({ id: 'sigil-' + name, brushes: ['cybersigil'], strokes: letterA('cybersigil', name === 'bramble' || name === 'spire' ? 0.3 : 0.6, ex) });
  for (const sty of ['claws', 'bands', 'spines', 'mixed']) cases.push({ id: 'rib-' + sty, brushes: ['ribcage'], strokes: letterA('ribcage', 1.0, { sty }) });
  cases.push({ id: 'rib-default-nosty', brushes: ['ribcage'], strokes: letterA('ribcage', 1.0) });
  // mixed letters
  cases.push({ id: 'mix-liquid-sigilblade', brushes: ['liquid', 'cybersigil'], strokes: [
    st(line([1, 0], [4, -9.5], 11, 0.25), 1.2, 21, { brush: 'liquid' }),
    st(line([4, -9.5], [7, 0], 11, -0.25), 0.6, 22, { brush: 'cybersigil' }),
    st(line([2.2, -4], [5.8, -4.2], 8, 0.15), 0.6, 23, { brush: 'cybersigil' })] });
  cases.push({ id: 'mix-marble-bramble', brushes: ['cybersigil'], strokes: [
    st(line([1, 0], [4, -9.5], 11, 0.25), 0.6, 31, { brush: 'cybersigil', sty: 'marble|auto|0.6' }),
    st(line([4, -9.5], [7, 0], 11, -0.25), 0.3, 32, { brush: 'cybersigil', sty: 'bramble|auto|0.6' }),
    st(line([2.2, -4], [5.8, -4.2], 8, 0.15), 0.3, 33, { brush: 'cybersigil', sty: 'bramble|auto|0.6' })] });
  cases.push({ id: 'mix-ironwork-knot', brushes: ['ironwork'], strokes: [
    st(line([1, 0], [1, -9.5], 9, 0.1), 0.5, 41, { brush: 'ironwork' }),
    st(line([1, -9.5], [7, -9.5], 9, 0.1), 0.5, 42, { brush: 'ironwork' }),
    st(line([4, -9.5], [4, -4], 6, 0), 0.5, 43, { brush: 'ironwork', kind: 'knot' })] });
  cases.push({ id: 'mix-circuit-pad-via', brushes: ['sigil'], strokes: [
    st(line([1, -2], [7, -2], 9, 0.05), 0.3, 51, { brush: 'sigil' }),
    st(line([4, -2], [4, -9], 9, 0.05), 0.3, 52, { brush: 'sigil' }),
    st([4, -9, 4.01, -9], 0.9, 53, { brush: 'sigil', kind: 'pad' }),
    st([1, -2, 1.01, -2], 0.6, 54, { brush: 'sigil', kind: 'via' })] });
  cases.push({ id: 'mix-wing-hub-cut', brushes: ['wingblade'], strokes: [
    st(line([4, -1], [1, -9], 9, 0.2), 1.0, 61, { brush: 'wingblade' }),
    st(line([4, -1], [4, -9.5], 9, 0), 1.0, 62, { brush: 'wingblade' }),
    st(line([4, -1], [7, -9], 9, -0.2), 1.0, 63, { brush: 'wingblade' }),
    st(line([2.5, -5], [5.5, -4], 6, 0), 0.8, 64, { brush: 'wingblade', neg: 1 })] });
  cases.push({ id: 'mix-sigil-web-pocket', brushes: ['cybersigil'], strokes: [
    st(line([1, 0], [4, -9.5], 11, 0.25), 0.6, 71, { brush: 'cybersigil' }),
    st(line([4, -9.5], [7, 0], 11, -0.25), 0.6, 72, { brush: 'cybersigil' }),
    st(line([3, -6], [5, -6], 5, 0), 0.4, 73, { brush: 'cybersigil', kind: 'web' })] });
  if (typeof module !== 'undefined') module.exports = cases;
  if (typeof window !== 'undefined') window.REGRESS_CASES = cases;
})();
